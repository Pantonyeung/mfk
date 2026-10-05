"""Independent synthetic combo/options vectors, outside the product checkout."""
import pathlib
import subprocess
import sys
import tempfile

root = pathlib.Path(sys.argv[1]).resolve()
package = pathlib.Path("com/morefunos/smt/storekernel/business")
main = root / "carrier/android/app/src/main/java" / package
test = root / "carrier/android/app/src/test/java" / package
review = pathlib.Path(__file__).resolve().parent
with tempfile.TemporaryDirectory(prefix="worker2-combo-") as folder:
    temp = pathlib.Path(folder)
    stub = temp / "src" / package / "FormalAdminConfigProducer.java"
    stub.parent.mkdir(parents=True)
    source = (main / "FormalAdminConfigProducer.java").read_text(encoding="utf-8")
    constants = ['public static final String AGGREGATE_TYPE = "ADMIN_ACTIVE_CONFIGURATION";',
                 'public static final String SCHEMA = "MFK_ADMIN_CONFIG_SYNC_V1";']
    for declaration in constants:
        assert declaration in source, "Production constants differ from the explicit stub"
    stub.write_text("package com.morefunos.smt.storekernel.business;\n"
                    "// Constants only: no Admin producer execution.\n"
                    "public final class FormalAdminConfigProducer {\n"
                    + "\n".join(constants) + "\n}\n", encoding="utf-8")
    classes = temp / "classes"
    classes.mkdir()
    subprocess.run(["java", "com.sun.tools.javac.Main", "-source", "17", "-target", "17",
                    "-Xlint:all,-options", "-d", str(classes), str(stub),
                    str(main / "FormalCheckoutSourceContracts.java"),
                    str(main / "FormalQuoteSelectionResolver.java"),
                    str(test / "FormalQuoteSelectionResolverTest.java"),
                    str(review / "native/Worker2ComboOptionsAcceptance.java")], check=True)
    result = subprocess.run(["java", "-cp", str(classes),
                             "com.morefunos.smt.storekernel.business.Worker2ComboOptionsAcceptance"])
sys.exit(result.returncode)
