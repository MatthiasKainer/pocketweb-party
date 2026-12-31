// The testbench: the app's own site-writing code (the files listed here, unchanged) on this machine's JVM.
plugins { kotlin("jvm") version "2.2.0"; application }
val app = "../../android/app/src/main/java/dev/pocketweb/app"
kotlin {
    jvmToolchain(17)
    sourceSets["main"].kotlin {
        srcDir("src")
        srcDir(app)
        include("Lab.kt", "AgentContext.kt", "AiEditPlanner.kt", "DirectEdits.kt", "EditAgent.kt", "LookWriter.kt","ListRows.kt", "PocketWebContext.kt",
            "SiteAgent.kt", "SiteCreationWriter.kt", "SitePalettes.kt", "ToolEditPlanner.kt")
    }
}
dependencies {
    implementation("org.json:json:20240303")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
}
application { mainClass.set("dev.pocketweb.app.LabKt") }
