package com.morefunos.smt.storekernel.business;

import com.morefunos.smt.storekernel.StoreKernelContract;
import com.morefunos.smt.storekernel.StoreKernelTransactionCoordinator;
import com.morefunos.smt.storekernel.business.FormalCheckoutPaymentConfirmHandler.BusinessDaySnapshot;
import com.morefunos.smt.storekernel.business.FormalCheckoutPaymentConfirmHandler.PricingSnapshot;
import com.morefunos.smt.storekernel.business.FormalCheckoutPaymentConfirmHandler.SecuritySnapshot;

import org.json.JSONException;
import org.json.JSONObject;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.function.LongSupplier;

/** Production binding for EXTERNAL_CUSTOMER_ORDER_ADMIT over the existing formal Store Kernel. */
final class FormalExternalCustomerOrderAdmitHandler implements FormalBusinessCommandRouter.Handler {
    private static final long QUOTE_TTL_MS = 60_000L;

    private final FormalCheckoutRoomSecurityProducer security;
    private final FormalQuoteRoomProducer quote;
    private final FormalCheckoutRoomPricingProducer pricing;
    private final FormalCheckoutRoomBusinessDayProducer businessDay;
    private final FormalRuntimeCapacityAuthority capacity;
    private final LongSupplier clock;

    FormalExternalCustomerOrderAdmitHandler(
        StoreKernelTransactionCoordinator coordinator,
        LongSupplier clock,
        FormalRuntimeCapacityAuthority capacity
    ) {
        this.clock = clock;
        this.security = new FormalCheckoutRoomSecurityProducer(coordinator, clock);
        this.quote = new FormalQuoteRoomProducer(coordinator, clock, QUOTE_TTL_MS);
        this.pricing = new FormalCheckoutRoomPricingProducer(coordinator, clock);
        this.businessDay = new FormalCheckoutRoomBusinessDayProducer(coordinator, clock);
        if (capacity == null) throw new IllegalArgumentException("MFP_RUNTIME_CAPACITY_DEPENDENCY_REQUIRED");
        this.capacity = capacity;
    }

    @Override
    public CompletableFuture<FormalBusinessCommandRouter.Outcome> prepare(
        FormalBusinessCommandContract.CommandEnvelope command
    ) {
        if (command == null || !"EXTERNAL_CUSTOMER_ORDER_ADMIT".equals(command.commandType)) {
            return CompletableFuture.completedFuture(
                FormalBusinessCommandRouter.Outcome.rejected("FORMAL_CUSTOMER_COMMAND_TYPE_INVALID")
            );
        }
        final JSONObject intent = command.payload.optJSONObject("intent");
        if (intent == null) {
            return CompletableFuture.completedFuture(
                FormalBusinessCommandRouter.Outcome.rejected("FORMAL_CUSTOMER_INTENT_REQUIRED")
            );
        }
        final long now = clock.getAsLong();
        if (now < 0) return failed("FORMAL_CUSTOMER_CLOCK_INVALID");
        final Instant committedAt = Instant.ofEpochMilli(now);

        final JSONObject quoteRequest;
        try {
            quoteRequest = new JSONObject()
                .put("schema", FormalQuoteRoomProducer.REQUEST_SCHEMA)
                .put("intent", new JSONObject(intent.toString()))
                // Existing formal quote authority is reused; Customer admission does not create another pricing engine.
                .put("channelId", "WALK_IN")
                .put("tenderId", JSONObject.NULL)
                .put("studentDiscountIntent", JSONObject.NULL);
        } catch (JSONException impossible) {
            return failed("FORMAL_CUSTOMER_QUOTE_REQUEST_INVALID");
        }

        final CompletableFuture<SecuritySnapshot> securityFuture = security.read(command);
        final CompletableFuture<BusinessDaySnapshot> dayFuture = businessDay.readActive(command);

        return quote.create(command.storeId, quoteRequest).thenCompose(created -> {
            final JSONObject pricingPayload;
            try {
                pricingPayload = new JSONObject()
                    .put("intent", new JSONObject(intent.toString()))
                    .put("review", new JSONObject().put("quoteRef", created.quote().quoteRef()));
            } catch (JSONException impossible) {
                return failed("FORMAL_CUSTOMER_PRICING_REQUEST_INVALID");
            }
            final FormalBusinessCommandContract.CommandEnvelope pricingCommand =
                new FormalBusinessCommandContract.CommandEnvelope(
                    command.requestId,
                    command.storeId,
                    command.deviceId,
                    command.staffSessionRef,
                    command.submissionId,
                    command.idempotencyKey,
                    command.commandType,
                    command.expectedRevision,
                    pricingPayload,
                    command.createdAt,
                    command.requestFingerprint
                );
            return pricing.validate(pricingCommand);
        }).thenCombine(securityFuture, (price, securitySnapshot) ->
            new CustomerPrepared(securitySnapshot, price))
          .thenCombine(dayFuture, (partial, day) -> new Prepared(partial.security(), partial.pricing(), day))
          .thenCompose(prepared -> capacity.prepareOwnPlatformAdmission(
              command,
              FormalExternalCustomerOrderCommitFactory.orderIdentity(command),
              prepared.pricing().validatedIntentJson()
          ).thenApply(capacityPlan -> new CapacityPrepared(prepared, capacityPlan)))
          .thenApply(bound -> {
              final Prepared prepared = bound.prepared();
              final FormalRuntimeCapacityAuthority.AdmissionPlan capacityPlan = bound.capacity();
              final long deadline = Math.min(
                  Math.min(prepared.security().validUntilEpochMs(), prepared.pricing().validUntilEpochMs()),
                  Math.min(prepared.day().validUntilEpochMs(), capacityPlan.validUntilEpochMs)
              );
              if (now >= deadline) {
                  return FormalBusinessCommandRouter.Outcome.rejected("FORMAL_CUSTOMER_FRESHNESS_EXPIRED");
              }
              final Object preview = command.payload.opt("previewAmountMinor");
              if (preview != null && preview != JSONObject.NULL) {
                  final long claimed = exactNonNegativeLong(preview, "FORMAL_CUSTOMER_PREVIEW_AMOUNT_INVALID");
                  if (claimed != prepared.pricing().quote().totalDueMinor()) {
                      return FormalBusinessCommandRouter.Outcome.rejected("CUSTOMER_MENU_PRICE_CHANGED");
                  }
              }
              return FormalBusinessCommandRouter.Outcome.commit(
                  FormalExternalCustomerOrderCommitFactory.create(
                      command,
                      prepared.pricing(),
                      prepared.security(),
                      prepared.day(),
                      capacityPlan,
                      committedAt,
                      deadline
                  )
              );
          });
    }

    private record CustomerPrepared(SecuritySnapshot security, PricingSnapshot pricing) { }
    private record Prepared(SecuritySnapshot security, PricingSnapshot pricing, BusinessDaySnapshot day) { }
    private record CapacityPrepared(
        Prepared prepared,
        FormalRuntimeCapacityAuthority.AdmissionPlan capacity
    ) { }

    static List<StoreKernelContract.AggregateReadDependency> mergeDependencies(
        List<StoreKernelContract.AggregateReadDependency>... groups
    ) {
        final Map<String, StoreKernelContract.AggregateReadDependency> merged = new LinkedHashMap<>();
        for (List<StoreKernelContract.AggregateReadDependency> group : groups) {
            for (StoreKernelContract.AggregateReadDependency item : group) {
                final String key = item.aggregateType + "\u0000" + item.aggregateId;
                final StoreKernelContract.AggregateReadDependency previous = merged.putIfAbsent(key, item);
                if (previous != null && previous.expectedRevision != item.expectedRevision) {
                    throw new IllegalStateException("FORMAL_CUSTOMER_DEPENDENCY_CONFLICT");
                }
            }
        }
        return List.copyOf(new ArrayList<>(merged.values()));
    }

    private static long exactNonNegativeLong(Object raw, String code) {
        if (!(raw instanceof Number)) throw new IllegalArgumentException(code);
        try {
            final long value = new BigDecimal(raw.toString()).longValueExact();
            if (value < 0 || value > FormalCheckoutRecords.MAX_SAFE_INTEGER) throw new ArithmeticException();
            return value;
        } catch (RuntimeException invalid) {
            throw new IllegalArgumentException(code, invalid);
        }
    }

    private static <T> CompletableFuture<T> failed(String code) {
        final CompletableFuture<T> future = new CompletableFuture<>();
        future.completeExceptionally(new IllegalStateException(code));
        return future;
    }
}
