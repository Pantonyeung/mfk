package com.morefunos.smt.storekernel.business;

import java.util.*;

/** Independent synthetic functional vectors; no Room, Android or live transactions. */
public final class Worker2ComboOptionsAcceptance {
    private static int passed, failed;
    public static void main(String[] args) {
        check("configured defaults and repeated child identity", () -> {
            var result = resolve(nested(), combo(), "dine-in");
            equal(6000L, result.unitMinor()); equal(12000L, result.lineTotalMinor());
            equal(2, result.comboSelections().size());
            equal("main", result.comboSelections().get(0).get("poolId"));
            equal("addon", result.comboSelections().get(1).get("poolId"));
            for (var child : result.comboSelections()) equal(List.of(selection("oat")), child.get("optionSelections"));
            equal(7, result.materialFactIds().size());
            equal(7, new HashSet<>(result.materialFactIds()).size());
        });
        check("required without defaults", () -> {
            var root=nested(); link(root).put("defaultOptionIds", List.of());
            rejects("FORMAL_QUOTE_OPTION_CARDINALITY", () -> resolve(root, combo(), "dine-in"));
        });
        check("explicit empty overrides required default", () -> {
            var line=combo(); child(line,0).put("optionSelections", List.of(selection()));
            rejects("FORMAL_QUOTE_OPTION_CARDINALITY", () -> resolve(nested(), line, "dine-in"));
        });
        check("optional explicit empty does not reapply default", () -> {
            var root=nested(); set(root).put("required",false); set(root).put("min",0);
            var line=combo(); child(line,0).put("optionSelections",List.of(selection()));
            var result=resolve(root,line,"dine-in"); equal(5800L,result.unitMinor());
            equal(List.of(selection()),result.comboSelections().get(0).get("optionSelections"));
        });
        check("MULTI min/max exact boundary", () -> {
            var root=multi(); equal(6600L,resolve(root,combo(),"dine-in").unitMinor());
        });
        check("below child min", () -> {
            var line=combo(); child(line,0).put("optionSelections",List.of(selection("oat")));
            rejects("FORMAL_QUOTE_OPTION_CARDINALITY", () -> resolve(multi(),line,"dine-in"));
        });
        check("above child max", () -> {
            var line=combo(); child(line,0).put("optionSelections",List.of(selection("oat","soy")));
            rejects("FORMAL_QUOTE_OPTION_CARDINALITY", () -> resolve(nested(),line,"dine-in"));
        });
        check("same product in distinct pools keeps separate overrides", () -> {
            var line=combo(); child(line,0).put("optionSelections",List.of(selection("soy")));
            child(line,1).put("optionSelections",List.of(selection("oat")));
            var result=resolve(nested(),line,"dine-in"); equal(6100L,result.unitMinor()); equal(12200L,result.lineTotalMinor());
            equal(List.of(selection("soy")),result.comboSelections().get(0).get("optionSelections"));
            equal(List.of(selection("oat")),result.comboSelections().get(1).get("optionSelections"));
        });
        check("combo takeaway +1 once without child standalone/service price", () -> {
            var root=nested(); var row=object(rows(catalog(root).get("combos")).get(0));
            row.put("takeawayAdjustment","0.00"); row.put("takeawaySurchargeEnabled",true);
            var result=resolve(root,combo(),"takeaway"); equal(6100L,result.unitMinor()); equal(12200L,result.lineTotalMinor());
        });
        check("resolved nested selections detach from caller", () -> {
            var line=combo(); var ids=new ArrayList<>(List.of("soy"));
            child(line,0).put("optionSelections",new ArrayList<>(List.of(map("optionSetId","milk","optionIds",ids))));
            var result=resolve(nested(),line,"dine-in"); ids.clear();
            child(line,0).put("productId","plain");
            equal("p1",result.comboSelections().get(0).get("productId"));
            equal(List.of(selection("soy")),result.comboSelections().get(0).get("optionSelections"));
        });
        check("plain combo regression", () -> equal(5600L,resolve(FormalQuoteSelectionResolverTest.fixture(),FormalQuoteSelectionResolverTest.combo(2),"dine-in").unitMinor()));
        check("ordinary product default regression", () -> equal(5200L,resolve(FormalQuoteSelectionResolverTest.fixture(),FormalQuoteSelectionResolverTest.product("p1",1),"dine-in").unitMinor()));
        System.out.println("WORKER2 FUNCTIONAL ACCEPTANCE: " + passed + " passed, " + failed + " failed; pure resolver only");
        if(failed!=0)System.exit(1);
    }
    private static Map<String,Object> nested() {
        var root=FormalQuoteSelectionResolverTest.fixture();
        for(var pool:rows(catalog(root).get("comboPools"))) {
            var group=object(rows(object(pool).get("groups")).get(0));
            object(rows(group.get("choices")).get(0)).put("productId","p1");
        }
        return root;
    }
    private static Map<String,Object> multi() {
        var root=nested(); set(root).put("selection","MULTI"); set(root).put("min",2); set(root).put("max",2);
        link(root).put("defaultOptionIds",List.of("oat","soy")); return root;
    }
    private static Map<String,Object> combo() {
        var line=FormalQuoteSelectionResolverTest.combo(2);
        child(line,0).put("productId","p1"); child(line,1).put("productId","p1"); return line;
    }
    private static FormalQuoteSelectionResolver.ResolvedLine resolve(Map<String,Object> root,Map<String,Object> line,String mode) {
        line.put("serviceMode",mode);
        return FormalQuoteSelectionResolver.resolve(catalog(root),object(root.get("optionCenter")),"HKD",line,mode);
    }
    private static Map<String,Object> selection(String...ids){return map("optionSetId","milk","optionIds",List.of(ids));}
    private static Map<String,Object> catalog(Map<String,Object> root){return object(root.get("catalog"));}
    private static Map<String,Object> set(Map<String,Object> root){return object(rows(object(root.get("optionCenter")).get("sets")).get(0));}
    private static Map<String,Object> link(Map<String,Object> root){return object(rows(object(root.get("optionCenter")).get("productLinks")).get(0));}
    private static Map<String,Object> child(Map<String,Object> line,int i){return object(rows(line.get("comboSelections")).get(i));}
    @SuppressWarnings("unchecked") private static Map<String,Object> object(Object raw){return (Map<String,Object>)raw;}
    @SuppressWarnings("unchecked") private static List<Object> rows(Object raw){return (List<Object>)raw;}
    private static Map<String,Object> map(Object...pairs){var out=new LinkedHashMap<String,Object>();for(int i=0;i<pairs.length;i+=2)out.put((String)pairs[i],pairs[i+1]);return out;}
    private static void equal(Object expected,Object actual){if(!Objects.equals(expected,actual))throw new AssertionError(expected+" != "+actual);}
    private static void rejects(String code,Runnable action){try{action.run();}catch(IllegalStateException error){equal(code,error.getMessage());return;}throw new AssertionError("Expected "+code);}
    private static void check(String name,Runnable action){try{action.run();passed++;System.out.println("PASS "+name);}catch(RuntimeException|AssertionError error){failed++;System.out.println("FAIL "+name+": "+error);}}
}
