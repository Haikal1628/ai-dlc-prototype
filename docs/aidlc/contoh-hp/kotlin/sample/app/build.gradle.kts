plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
    alias(libs.plugins.roborazzi)
    alias(libs.plugins.spotless)
}

android {
    namespace = "com.example.pocket"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.example.pocket"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        // A stand-in: nothing answers there, so the app shows its failed state until a real address stands here.
        buildConfigField("String", "API_URL", "\"https://example.com/\"")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    testOptions.unitTests.isIncludeAndroidResources = true

    // The locked tests lie at the root of the project and run with the app's own unit tests.
    sourceSets.named("test") { kotlin.directories += "../test/acceptance" }
}

// The Android that the tests run on. Gradle fetches it like any library, so that Robolectric fetches nothing while the tests run.
val robolectricSdk = configurations.create("robolectricSdk") {
    isTransitive = false
    isCanBeConsumed = false
}

class RobolectricJar(@get:Classpath val jar: FileCollection) : CommandLineArgumentProvider {
    override fun asArguments() = listOf("-Drobolectric.dependency.dir=${jar.singleFile.parent}")
}

tasks.withType<Test>().configureEach {
    maxHeapSize = "1536m"
    jvmArgumentProviders += RobolectricJar(robolectricSdk)
    // ArchitectureTest reads these files as text, so a change of them has to run the tests again.
    inputs.files("../docs/structure.md", "src").withPathSensitivity(PathSensitivity.RELATIVE)
    // What Robolectric asks for on Java 17: https://robolectric.org/getting-started/
    jvmArgs(
        listOf("java.lang", "java.util", "java.io", "java.net", "java.security", "java.text", "jdk.internal.access")
            .map { "--add-opens=java.base/$it=ALL-UNNAMED" } +
            listOf(
                "--add-opens=java.desktop/java.awt.font=ALL-UNNAMED",
                "--add-opens=jdk.compiler/com.sun.tools.javac.api=ALL-UNNAMED",
            ),
    )
}

spotless {
    // Not test/acceptance: nobody rewrites a locked test.
    kotlin {
        target("src/**/*.kt")
        ktlint(libs.versions.ktlint.get())
    }
    kotlinGradle { ktlint(libs.versions.ktlint.get()) }
}

dependencies {
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.hilt.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.navigation3)
    implementation(libs.androidx.navigation3.runtime)
    implementation(libs.androidx.navigation3.ui)
    implementation(libs.androidx.room.ktx)
    implementation(libs.androidx.room.runtime)
    implementation(libs.hilt.android)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.retrofit)
    implementation(libs.retrofit.serialization)
    ksp(libs.androidx.room.compiler)
    ksp(libs.hilt.compiler)

    debugImplementation(libs.androidx.compose.ui.test.manifest)
    debugImplementation(libs.androidx.compose.ui.tooling)

    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.androidx.compose.ui.test.junit4)
    testImplementation(libs.androidx.test.junit)
    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.roborazzi)
    "robolectricSdk"(libs.robolectric.sdk35)
}
