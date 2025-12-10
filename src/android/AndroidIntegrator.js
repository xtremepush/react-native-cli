/**
 * AndroidIntegrator
 *
 * Production-ready implementation for Android integration.
 * Handles all Android-specific integration tasks:
 * - settings.gradle modifications (Maven repository)
 * - build.gradle (project & app level) modifications
 * - AndroidManifest.xml permissions (using xml2js)
 * - MainActivity modifications (Java/Kotlin)
 * - MainApplication initialization (Java/Kotlin)
 * - Native module file copying with package replacement
 */

const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');
const xml2js = require('xml2js');

const ContentInjector = require('../utils/content-injector');
const ConfigManager = require('../core/ConfigManager');

class AndroidIntegrator {
    constructor(config, projectInfo, dryRun = false) {
        this.config = config;
        this.projectInfo = projectInfo;
        this.dryRun = dryRun;
        this.injector = new ContentInjector({ dryRun, verbose: true, backup: true });
        this.configManager = new ConfigManager();
        this.configManager.config = config;

        // XML parser/builder for AndroidManifest.xml
        this.xmlParser = new xml2js.Parser({
            explicitArray: false,
            mergeAttrs: false,
            attrkey: '$',
            charkey: '_'
        });
        this.xmlBuilder = new xml2js.Builder({
            xmldec: { version: '1.0', encoding: 'utf-8' },
            renderOpts: { pretty: true, indent: '    ', newline: '\n' },
            headless: false
        });

        this.results = {
            success: true,
            filesModified: [],
            filesCreated: [],
            skipped: [],
            warnings: [],
            errors: []
        };
    }

    /**
     * Run full Android integration
     */
    async integrate() {
        console.log(chalk.gray('  Starting Android integration...\n'));

        try {
            // Load integration matrix
            const matrix = require('../data/integration_matrix.json');
            const androidMatrix = matrix.android;

            // Step 1: Modify settings.gradle
            console.log(chalk.gray('  [1/7] Modifying settings.gradle...'));
            await this.modifySettingsGradle(androidMatrix.settingsGradle);

            // Step 2: Modify project-level build.gradle
            console.log(chalk.gray('  [2/7] Modifying project build.gradle...'));
            await this.modifyProjectBuildGradle(androidMatrix.buildGradleProject);

            // Step 3: Modify app-level build.gradle
            console.log(chalk.gray('  [3/7] Modifying app build.gradle...'));
            await this.modifyAppBuildGradle(androidMatrix.buildGradleApp);

            // Step 4: Modify AndroidManifest.xml
            console.log(chalk.gray('  [4/7] Modifying AndroidManifest.xml...'));
            await this.modifyAndroidManifest(androidMatrix.androidManifest);

            // Step 5: Modify MainActivity
            console.log(chalk.gray('  [5/7] Modifying MainActivity...'));
            await this.modifyMainActivity(androidMatrix.mainActivity);

            // Step 6: Modify MainApplication
            console.log(chalk.gray('  [6/7] Modifying MainApplication...'));
            await this.modifyMainApplication(androidMatrix.mainApplication);

            // Step 7: Copy native module files
            console.log(chalk.gray('  [7/7] Copying native bridge files...'));
            await this.copyNativeModuleFiles(androidMatrix.nativeModuleFiles);

            // Step 8: Check for warnings
            await this.checkWarnings(androidMatrix.warnings);

            console.log(chalk.green('\n  ✅ Android integration complete!'));

        } catch (error) {
            this.results.success = false;
            this.results.errors.push(error.message);
            console.log(chalk.red(`\n  ❌ Android integration failed: ${error.message}`));
            if (process.env.DEBUG) {
                console.error(error.stack);
            }
        }

        return this.results;
    }

    /**
     * Verify Android integration status
     */
    async verify() {
        const checks = [];

        // Check settings.gradle
        if (this.projectInfo.paths.androidSettingsGradle) {
            checks.push(await this.verifyFile(
                this.projectInfo.paths.androidSettingsGradle,
                'maven.xtremepush.com',
                'settings.gradle - Maven repository'
            ));
        }

        // Check project build.gradle
        if (this.projectInfo.paths.androidBuildGradle) {
            checks.push(await this.verifyFile(
                this.projectInfo.paths.androidBuildGradle,
                'com.google.gms:google-services',
                'build.gradle - Google Services classpath'
            ));
        }

        // Check app build.gradle
        const appGradlePath = path.join(this.projectInfo.paths.android, 'app', 'build.gradle');
        checks.push(await this.verifyFile(
            appGradlePath,
            'ie.imobile.extremepush:XtremePush_lib',
            'app/build.gradle - XtremePush SDK dependency'
        ));

        checks.push(await this.verifyFile(
            appGradlePath,
            "apply plugin: 'com.google.gms.google-services'",
            'app/build.gradle - Google Services plugin'
        ));

        // Check AndroidManifest for permissions
        if (this.projectInfo.paths.androidManifest) {
            checks.push(await this.verifyFile(
                this.projectInfo.paths.androidManifest,
                'ACCESS_FINE_LOCATION',
                'AndroidManifest.xml - Location permissions'
            ));
        }

        // Check MainApplication
        if (this.projectInfo.paths.androidMainApplication) {
            checks.push(await this.verifyFile(
                this.projectInfo.paths.androidMainApplication,
                'RNXtremepushReactPackage',
                'MainApplication - Package registration'
            ));
            checks.push(await this.verifyFile(
                this.projectInfo.paths.androidMainApplication,
                'PushConnector.Builder',
                'MainApplication - SDK initialization'
            ));
        }

        // Check MainActivity
        if (this.projectInfo.paths.androidMainActivity) {
            checks.push(await this.verifyFile(
                this.projectInfo.paths.androidMainActivity,
                'initialNotificationPayload',
                'MainActivity - Notification capture'
            ));
        }

        // Check native module files
        const moduleFilePath = path.join(
            this.projectInfo.paths.android,
            'app', 'src', 'main', 'java',
            this.projectInfo.androidPackagePath,
            'RNXtremepushReactModule.java'
        );
        checks.push({
            name: 'Native Module - RNXtremepushReactModule.java',
            passed: await fs.pathExists(moduleFilePath),
            filePath: moduleFilePath
        });

        // Determine overall status
        const passed = checks.filter(c => c.passed).length;
        const total = checks.length;

        let status;
        if (passed === total) {
            status = 'complete';
        } else if (passed > 0) {
            status = 'partial';
        } else {
            status = 'not_integrated';
        }

        return { status, checks };
    }

    async verifyFile(filePath, marker, name) {
        const result = await this.injector.checkMarker(filePath, marker);
        return {
            name,
            passed: result.exists,
            filePath
        };
    }

    // =========================================================================
    // SETTINGS.GRADLE MODIFICATION
    // =========================================================================

    /**
     * Modify settings.gradle to add Maven repository
     * Handles both new (dependencyResolutionManagement) and old (allprojects) styles
     */
    async modifySettingsGradle(config) {
        const filePath = this.projectInfo.paths.androidSettingsGradle;

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('settings.gradle not found - skipping Maven repository injection');
            return;
        }

        let content = await fs.readFile(filePath, 'utf8');
        const idempotencyCheck = 'maven.xtremepush.com';
        const mavenRepoGroovy = `maven { url 'https://maven.xtremepush.com/artifactory/libs-release-local/' }`;
        const mavenRepoKotlin = `maven { url = uri("https://maven.xtremepush.com/artifactory/libs-release-local/") }`;
        const isKotlinDsl = filePath.endsWith('.kts');
        const mavenRepo = isKotlinDsl ? mavenRepoKotlin : mavenRepoGroovy;

        // Check if already added
        if (content.includes(idempotencyCheck)) {
            console.log(chalk.gray(`  ⏭  Skipped settings.gradle (already configured)`));
            this.results.skipped.push(filePath);
            return;
        }

        let modified = false;

        // Strategy 1: Find dependencyResolutionManagement block and inject into its repositories
        // This is where SDK dependencies are resolved in modern React Native (0.71+)
        const depResManagementResult = this.injectIntoBlock(content, 'dependencyResolutionManagement', 'repositories', mavenRepo);
        if (depResManagementResult.success) {
            content = depResManagementResult.content;
            modified = true;
        }

        // Strategy 2: If no dependencyResolutionManagement found, try allprojects block (older style)
        if (!modified) {
            const allProjectsResult = this.injectIntoBlock(content, 'allprojects', 'repositories', mavenRepo);
            if (allProjectsResult.success) {
                content = allProjectsResult.content;
                modified = true;
            }
        }

        // Strategy 3: If still not modified, check if we need to add the entire block
        if (!modified) {
            // Check if dependencyResolutionManagement exists but without repositories
            if (content.includes('dependencyResolutionManagement')) {
                // Add repositories block inside dependencyResolutionManagement
                const blockPattern = /(dependencyResolutionManagement\s*\{)/;
                if (blockPattern.test(content)) {
                    const repoBlock = isKotlinDsl
                        ? `\n    repositories {\n        ${mavenRepo}\n        google()\n        mavenCentral()\n    }`
                        : `\n    repositories {\n        ${mavenRepo}\n        google()\n        mavenCentral()\n    }`;
                    content = content.replace(blockPattern, `$1${repoBlock}`);
                    modified = true;
                }
            }
        }

        // Strategy 4: Add dependencyResolutionManagement block if it doesn't exist
        if (!modified) {
            const newBlock = isKotlinDsl
                ? `\ndependencyResolutionManagement {\n    repositoriesMode.set(RepositoriesMode.PREFER_SETTINGS)\n    repositories {\n        ${mavenRepo}\n        google()\n        mavenCentral()\n    }\n}\n`
                : `\ndependencyResolutionManagement {\n    repositoriesMode.set(RepositoriesMode.PREFER_SETTINGS)\n    repositories {\n        ${mavenRepo}\n        google()\n        mavenCentral()\n    }\n}\n`;

            // Find the best insertion point - must be AFTER pluginManagement, plugins, and extensions.configure
            // but BEFORE rootProject.name, include, or other statements
            // Gradle requires: pluginManagement {} -> plugins {} -> dependencyResolutionManagement {} -> other statements

            const insertionPoint = this.findDependencyResolutionInsertionPoint(content);

            if (insertionPoint >= 0) {
                content = content.slice(0, insertionPoint) + '\n' + newBlock + content.slice(insertionPoint);
                modified = true;
            } else {
                // Fallback: insert before rootProject.name or include statements
                const rootProjectMatch = content.match(/^(rootProject\.name|include\s)/m);
                if (rootProjectMatch) {
                    const insertIndex = rootProjectMatch.index;
                    content = content.slice(0, insertIndex) + newBlock + '\n' + content.slice(insertIndex);
                    modified = true;
                }
            }
        }

        if (modified) {
            if (!this.dryRun) {
                await fs.writeFile(filePath, content, 'utf8');
            }
            this.results.filesModified.push(filePath);
            console.log(chalk.green(`  ✓ Modified: settings.gradle`));
        } else {
            this.results.warnings.push('Could not find repositories block in settings.gradle - manual configuration may be needed');
        }
    }

    /**
     * Helper method to inject content into a nested block structure
     * e.g., inject into repositories {} inside dependencyResolutionManagement {}
     */
    injectIntoBlock(content, outerBlockName, innerBlockName, injection) {
        // Find the outer block
        const outerPattern = new RegExp(`(${outerBlockName}\\s*\\{)`, 'g');
        const outerMatch = outerPattern.exec(content);

        if (!outerMatch) {
            return { success: false, content };
        }

        // Find the opening brace position
        const outerStart = outerMatch.index + outerMatch[0].length;

        // Now find the inner block within the outer block
        // We need to track brace depth to find the correct scope
        let braceDepth = 1;
        let pos = outerStart;
        let innerBlockStart = -1;
        let innerBlockRepoStart = -1;

        while (pos < content.length && braceDepth > 0) {
            const char = content[pos];

            if (char === '{') {
                braceDepth++;
            } else if (char === '}') {
                braceDepth--;
            }

            // Look for inner block name while we're at depth 1 (inside outer block)
            if (braceDepth === 1 && innerBlockStart === -1) {
                const remaining = content.slice(pos);
                const innerPattern = new RegExp(`^${innerBlockName}\\s*\\{`);
                const innerMatch = remaining.match(innerPattern);
                if (innerMatch) {
                    innerBlockStart = pos;
                    innerBlockRepoStart = pos + innerMatch[0].length;
                    braceDepth++; // We're now inside the inner block
                    pos += innerMatch[0].length - 1;
                }
            }

            pos++;
        }

        if (innerBlockRepoStart === -1) {
            return { success: false, content };
        }

        // Inject the maven repo right after the opening brace of repositories
        const newContent =
            content.slice(0, innerBlockRepoStart) +
            `\n        ${injection}` +
            content.slice(innerBlockRepoStart);

        return { success: true, content: newContent };
    }

    /**
     * Find the correct insertion point for dependencyResolutionManagement block
     * Must be AFTER: pluginManagement {}, plugins {}, extensions.configure()
     * Must be BEFORE: rootProject.name, include, other statements
     */
    findDependencyResolutionInsertionPoint(content) {
        // Track the end position of special blocks that must come before dependencyResolutionManagement
        let lastSpecialBlockEnd = -1;

        // Find end of pluginManagement block (handles both single-line and multi-line)
        const pluginMgmtEnd = this.findBlockEnd(content, 'pluginManagement');
        if (pluginMgmtEnd > lastSpecialBlockEnd) {
            lastSpecialBlockEnd = pluginMgmtEnd;
        }

        // Find end of plugins block
        const pluginsEnd = this.findBlockEnd(content, 'plugins');
        if (pluginsEnd > lastSpecialBlockEnd) {
            lastSpecialBlockEnd = pluginsEnd;
        }

        // Find end of extensions.configure() call (React Native specific)
        const extensionsPattern = /extensions\.configure\s*\([^)]*\)\s*\{[^}]*\}/g;
        let extensionsMatch;
        while ((extensionsMatch = extensionsPattern.exec(content)) !== null) {
            const endPos = extensionsMatch.index + extensionsMatch[0].length;
            if (endPos > lastSpecialBlockEnd) {
                lastSpecialBlockEnd = endPos;
            }
        }

        // Skip any trailing whitespace/newlines after the last special block
        if (lastSpecialBlockEnd > 0) {
            while (lastSpecialBlockEnd < content.length &&
                   (content[lastSpecialBlockEnd] === ' ' ||
                    content[lastSpecialBlockEnd] === '\t' ||
                    content[lastSpecialBlockEnd] === '\n' ||
                    content[lastSpecialBlockEnd] === '\r')) {
                lastSpecialBlockEnd++;
            }
            // Back up to include one newline for formatting
            if (lastSpecialBlockEnd > 0 && content[lastSpecialBlockEnd - 1] === '\n') {
                lastSpecialBlockEnd--;
            }
        }

        return lastSpecialBlockEnd;
    }

    /**
     * Find the end position of a Gradle block (handles both single-line and multi-line)
     */
    findBlockEnd(content, blockName) {
        const pattern = new RegExp(`${blockName}\\s*\\{`);
        const match = content.match(pattern);

        if (!match) {
            return -1;
        }

        const startPos = match.index + match[0].length;
        let braceDepth = 1;
        let pos = startPos;

        while (pos < content.length && braceDepth > 0) {
            if (content[pos] === '{') {
                braceDepth++;
            } else if (content[pos] === '}') {
                braceDepth--;
            }
            pos++;
        }

        return pos; // Position right after the closing brace
    }

    // =========================================================================
    // PROJECT BUILD.GRADLE MODIFICATION
    // =========================================================================

    /**
     * Modify project-level build.gradle
     * Adds Maven repository and Google Services classpath
     */
    async modifyProjectBuildGradle(config) {
        const filePath = this.projectInfo.paths.androidBuildGradle;

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('Project build.gradle not found');
            return;
        }

        let content = await fs.readFile(filePath, 'utf8');
        let modified = false;

        // Add Maven repository to buildscript.repositories (if exists)
        if (!content.includes('maven.xtremepush.com')) {
            const buildscriptRepoPattern = /(buildscript\s*\{[\s\S]*?repositories\s*\{)/;
            if (buildscriptRepoPattern.test(content)) {
                content = content.replace(
                    buildscriptRepoPattern,
                    `$1\n        maven { url 'https://maven.xtremepush.com/artifactory/libs-release-local/' }`
                );
                modified = true;
            }

            // Also add to allprojects.repositories if it exists
            const allprojectsRepoPattern = /(allprojects\s*\{[\s\S]*?repositories\s*\{)/;
            if (allprojectsRepoPattern.test(content)) {
                content = content.replace(
                    allprojectsRepoPattern,
                    `$1\n        maven { url 'https://maven.xtremepush.com/artifactory/libs-release-local/' }`
                );
                modified = true;
            }
        }

        // Add Google Services classpath
        if (!content.includes('com.google.gms:google-services')) {
            const buildscriptDepsPattern = /(buildscript\s*\{[\s\S]*?dependencies\s*\{)/;
            if (buildscriptDepsPattern.test(content)) {
                content = content.replace(
                    buildscriptDepsPattern,
                    `$1\n        classpath 'com.google.gms:google-services:4.4.2'`
                );
                modified = true;
            }
        }

        if (modified) {
            if (!this.dryRun) {
                await fs.writeFile(filePath, content, 'utf8');
            }
            this.results.filesModified.push(filePath);
            console.log(chalk.green(`  ✓ Modified: build.gradle (project)`));
        } else {
            console.log(chalk.gray(`  ⏭  Skipped build.gradle (project) - already configured or structure not recognized`));
            this.results.skipped.push(filePath);
        }
    }

    // =========================================================================
    // APP BUILD.GRADLE MODIFICATION
    // =========================================================================

    /**
     * Modify app-level build.gradle
     * Adds SDK dependencies and applies Google Services plugin
     */
    async modifyAppBuildGradle(config) {
        const filePath = path.join(this.projectInfo.paths.android, 'app', 'build.gradle');

        if (!await fs.pathExists(filePath)) {
            this.results.warnings.push('App build.gradle not found');
            return;
        }

        let content = await fs.readFile(filePath, 'utf8');
        let modified = false;
        let addedDeps = [];

        // Dependencies to add (from integration matrix with updated versions)
        const dependencies = [
            { artifact: 'ie.imobile.extremepush:XtremePush_lib', version: '9.6.0' },
            { artifact: 'com.google.firebase:firebase-messaging', version: '25.0.0' },
            { artifact: 'com.google.android.gms:play-services-location', version: '21.3.0' },
            { artifact: 'com.squareup.okhttp3:okhttp', version: '5.1.0' },
            { artifact: 'com.squareup:otto', version: '1.3.8' },
            { artifact: 'com.google.code.gson:gson', version: '2.11.0' },
            { artifact: 'androidx.security:security-crypto', version: '1.0.0' },
            { artifact: 'androidx.work:work-runtime', version: '2.10.3' },
            { artifact: 'org.altbeacon:android-beacon-library', version: '2.19.2' }
        ];

        // Find dependencies block
        const depsPattern = /dependencies\s*\{/;
        const depsMatch = content.match(depsPattern);

        if (depsMatch) {
            for (const dep of dependencies) {
                // Check if dependency already exists (check artifact name without version)
                const artifactName = dep.artifact.split(':')[1]; // e.g., "XtremePush_lib"
                if (!content.includes(dep.artifact.split(':').slice(0, 2).join(':'))) {
                    const depLine = `\n    implementation '${dep.artifact}:${dep.version}'`;
                    const insertIndex = depsMatch.index + depsMatch[0].length;
                    content = content.slice(0, insertIndex) + depLine + content.slice(insertIndex);
                    addedDeps.push(artifactName);
                    modified = true;
                }
            }
        }

        // Apply Google Services plugin at end of file
        if (!content.includes("apply plugin: 'com.google.gms.google-services'")) {
            content = content.trimEnd() + "\n\napply plugin: 'com.google.gms.google-services'\n";
            modified = true;
        }

        if (modified) {
            if (!this.dryRun) {
                await fs.writeFile(filePath, content, 'utf8');
            }
            this.results.filesModified.push(filePath);
            if (addedDeps.length > 0) {
                console.log(chalk.green(`  ✓ Added ${addedDeps.length} dependencies to: build.gradle (app)`));
            } else {
                console.log(chalk.green(`  ✓ Modified: build.gradle (app)`));
            }
        } else {
            console.log(chalk.gray(`  ⏭  Skipped build.gradle (app) - already configured`));
            this.results.skipped.push(filePath);
        }
    }

    // =========================================================================
    // ANDROID MANIFEST MODIFICATION (using xml2js)
    // =========================================================================

    /**
     * Modify AndroidManifest.xml using xml2js for proper XML handling
     * Adds location permissions if enabled
     */
    async modifyAndroidManifest(config) {
        const filePath = this.projectInfo.paths.androidManifest;

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('AndroidManifest.xml not found');
            return;
        }

        // Check if location services should be enabled
        if (this.config.enableLocationServices === false) {
            console.log(chalk.gray(`  ⏭  Skipped AndroidManifest.xml (location services disabled)`));
            return;
        }

        try {
            const xmlContent = await fs.readFile(filePath, 'utf8');

            // Parse XML
            const parsed = await this.xmlParser.parseStringPromise(xmlContent);

            // Permissions to add
            const permissionsToAdd = [
                'android.permission.ACCESS_COARSE_LOCATION',
                'android.permission.ACCESS_FINE_LOCATION',
                'android.permission.ACCESS_BACKGROUND_LOCATION'
            ];

            // Ensure uses-permission is an array
            if (!parsed.manifest['uses-permission']) {
                parsed.manifest['uses-permission'] = [];
            } else if (!Array.isArray(parsed.manifest['uses-permission'])) {
                parsed.manifest['uses-permission'] = [parsed.manifest['uses-permission']];
            }

            // Get existing permissions
            const existingPermissions = parsed.manifest['uses-permission']
                .map(p => p.$ && p.$['android:name'])
                .filter(Boolean);

            // Add missing permissions
            let added = 0;
            for (const permission of permissionsToAdd) {
                if (!existingPermissions.includes(permission)) {
                    parsed.manifest['uses-permission'].push({
                        $: { 'android:name': permission }
                    });
                    added++;
                }
            }

            if (added > 0) {
                // Rebuild XML
                const newXml = this.xmlBuilder.buildObject(parsed);

                if (!this.dryRun) {
                    await fs.writeFile(filePath, newXml, 'utf8');
                }
                this.results.filesModified.push(filePath);
                console.log(chalk.green(`  ✓ Added ${added} permission(s) to: AndroidManifest.xml`));
            } else {
                console.log(chalk.gray(`  ⏭  Skipped AndroidManifest.xml (permissions already exist)`));
                this.results.skipped.push(filePath);
            }

        } catch (error) {
            this.results.errors.push(`AndroidManifest.xml: ${error.message}`);
            console.log(chalk.red(`  ✗ Failed to modify AndroidManifest.xml: ${error.message}`));
        }
    }

    // =========================================================================
    // MAINACTIVITY MODIFICATION
    // =========================================================================

    /**
     * Modify MainActivity to capture notification payload
     * Supports both Java and Kotlin
     */
    async modifyMainActivity(config) {
        let filePath = this.projectInfo.paths.androidMainActivity;

        // If not detected, try to find it
        if (!filePath) {
            filePath = await this.findMainActivity();
        }

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('MainActivity not found - cold start notifications may not work');
            return;
        }

        const isKotlin = filePath.endsWith('.kt');
        let content = await fs.readFile(filePath, 'utf8');

        // Idempotency check
        if (content.includes('initialNotificationPayload')) {
            console.log(chalk.gray(`  ⏭  Skipped MainActivity (already configured)`));
            this.results.skipped.push(filePath);
            return;
        }

        let modified = false;

        if (isKotlin) {
            modified = await this.modifyMainActivityKotlin(filePath, content);
        } else {
            modified = await this.modifyMainActivityJava(filePath, content);
        }

        if (modified) {
            this.results.filesModified.push(filePath);
            console.log(chalk.green(`  ✓ Modified: MainActivity.${isKotlin ? 'kt' : 'java'}`));
        }
    }

    /**
     * Modify MainActivity.java
     */
    async modifyMainActivityJava(filePath, content) {
        // Add imports
        const importsToAdd = [
            'import android.os.Bundle;',
            'import android.content.Intent;'
        ];

        for (const imp of importsToAdd) {
            if (!content.includes(imp.replace(';', ''))) {
                // Insert after package declaration
                content = content.replace(
                    /(package\s+[^;]+;\s*\n)/,
                    `$1\n${imp}\n`
                );
            }
        }

        // Add static field after class declaration
        const staticField = `
    // XtremePush: Static variable to hold the initial notification payload
    public static Bundle initialNotificationPayload = null;
`;
        content = content.replace(
            /(public\s+class\s+MainActivity[^{]*\{)/,
            `$1${staticField}`
        );

        // Add onCreate payload capture
        // First, check if onCreate exists
        if (content.includes('onCreate')) {
            // Find super.onCreate and insert before it
            const onCreateCode = `
        // XtremePush: Capture notification payload BEFORE super.onCreate()
        Intent captureIntent = getIntent();
        if (captureIntent != null && captureIntent.getExtras() != null) {
            Bundle extras = captureIntent.getExtras();
            if (extras.containsKey("id") || extras.containsKey("deeplink") ||
                extras.containsKey("xpush") || extras.containsKey("campaignId") ||
                extras.containsKey("ie.imobile.extremepush.GCMIntenService.extras_push_message") ||
                extras.containsKey("ie.imobile.extremepush.extras_from_notification")) {
                initialNotificationPayload = new Bundle(extras);
                android.util.Log.d("MainActivity", "XtremePush: Captured notification payload");
            }
        }
`;
            content = content.replace(
                /(super\.onCreate\s*\([^)]*\)\s*;)/,
                onCreateCode + '\n        $1'
            );
        } else {
            // Create onCreate method
            const onCreateMethod = `
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // XtremePush: Capture notification payload BEFORE super.onCreate()
        Intent captureIntent = getIntent();
        if (captureIntent != null && captureIntent.getExtras() != null) {
            Bundle extras = captureIntent.getExtras();
            if (extras.containsKey("id") || extras.containsKey("deeplink") ||
                extras.containsKey("xpush") || extras.containsKey("campaignId")) {
                initialNotificationPayload = new Bundle(extras);
            }
        }
        super.onCreate(savedInstanceState);
    }
`;
            // Insert after static field (before first method or at end of class)
            content = content.replace(
                /(initialNotificationPayload\s*=\s*null;\s*\n)/,
                `$1${onCreateMethod}`
            );
        }

        if (!this.dryRun) {
            await fs.writeFile(filePath, content, 'utf8');
        }
        return true;
    }

    /**
     * Modify MainActivity.kt
     */
    async modifyMainActivityKotlin(filePath, content) {
        // Add imports
        const importsToAdd = [
            'import android.os.Bundle',
            'import android.content.Intent'
        ];

        for (const imp of importsToAdd) {
            if (!content.includes(imp)) {
                content = content.replace(
                    /(package\s+[^\n]+\n)/,
                    `$1\n${imp}\n`
                );
            }
        }

        // Add companion object with static field
        const companionObject = `
    companion object {
        // XtremePush: Static variable to hold the initial notification payload
        @JvmStatic
        var initialNotificationPayload: Bundle? = null
    }
`;
        content = content.replace(
            /(class\s+MainActivity[^{]*\{)/,
            `$1${companionObject}`
        );

        // Add onCreate payload capture
        if (content.includes('onCreate')) {
            const onCreateCode = `
        // XtremePush: Capture notification payload BEFORE super.onCreate()
        intent?.extras?.let { extras ->
            if (extras.containsKey("id") || extras.containsKey("deeplink") ||
                extras.containsKey("xpush") || extras.containsKey("campaignId") ||
                extras.containsKey("ie.imobile.extremepush.GCMIntenService.extras_push_message") ||
                extras.containsKey("ie.imobile.extremepush.extras_from_notification")) {
                initialNotificationPayload = Bundle(extras)
                android.util.Log.d("MainActivity", "XtremePush: Captured notification payload")
            }
        }
`;
            content = content.replace(
                /(super\.onCreate\s*\([^)]*\))/,
                onCreateCode + '\n        $1'
            );
        } else {
            // Create onCreate method
            const onCreateMethod = `
    override fun onCreate(savedInstanceState: Bundle?) {
        // XtremePush: Capture notification payload BEFORE super.onCreate()
        intent?.extras?.let { extras ->
            if (extras.containsKey("id") || extras.containsKey("deeplink") ||
                extras.containsKey("xpush") || extras.containsKey("campaignId")) {
                initialNotificationPayload = Bundle(extras)
            }
        }
        super.onCreate(savedInstanceState)
    }
`;
            content = content.replace(
                /(initialNotificationPayload:\s*Bundle\?\s*=\s*null\s*\n\s*\})/,
                `$1${onCreateMethod}`
            );
        }

        if (!this.dryRun) {
            await fs.writeFile(filePath, content, 'utf8');
        }
        return true;
    }

    // =========================================================================
    // MAINAPPLICATION MODIFICATION
    // =========================================================================

    /**
     * Modify MainApplication to initialize XtremePush SDK
     * Supports both Java and Kotlin
     */
    async modifyMainApplication(config) {
        let filePath = this.projectInfo.paths.androidMainApplication;

        // If not detected, try to find it
        if (!filePath) {
            filePath = await this.findMainApplication();
        }

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('MainApplication not found - SDK will not initialize');
            return;
        }

        const isKotlin = filePath.endsWith('.kt');
        let content = await fs.readFile(filePath, 'utf8');

        // Idempotency check
        if (content.includes('RNXtremepushReactPackage')) {
            console.log(chalk.gray(`  ⏭  Skipped MainApplication (already configured)`));
            this.results.skipped.push(filePath);
            return;
        }

        let modified = false;

        if (isKotlin) {
            modified = await this.modifyMainApplicationKotlin(filePath, content);
        } else {
            modified = await this.modifyMainApplicationJava(filePath, content);
        }

        if (modified) {
            this.results.filesModified.push(filePath);
            console.log(chalk.green(`  ✓ Modified: MainApplication.${isKotlin ? 'kt' : 'java'}`));
        }
    }

    /**
     * Modify MainApplication.java
     */
    async modifyMainApplicationJava(filePath, content) {
        // Add imports
        const importsToAdd = [
            'import ie.imobile.extremepush.PushConnector;',
            'import android.util.Log;'
        ];

        for (const imp of importsToAdd) {
            if (!content.includes(imp.replace(';', ''))) {
                content = content.replace(
                    /(package\s+[^;]+;\s*\n)/,
                    `$1\n${imp}\n`
                );
            }
        }

        // Add RNXtremepushReactPackage to getPackages()
        // Look for the packages.add pattern or the return statement
        if (content.includes('new PackageList(this).getPackages()')) {
            content = content.replace(
                /(List<ReactPackage>\s+packages\s*=\s*new\s+PackageList\(this\)\.getPackages\(\);)/,
                `$1\n      packages.add(new RNXtremepushReactPackage());`
            );
        } else if (content.includes('PackageList(this).packages')) {
            // Kotlin-style in Java (rare but possible)
            content = content.replace(
                /(PackageList\(this\)\.packages)/,
                `$1.apply { add(RNXtremepushReactPackage()) }`
            );
        }

        // Add SDK initialization in onCreate
        const appKey = this.config.androidAppKey || this.config.applicationKey || 'YOUR_APP_KEY';
        const senderId = this.config.googleSenderId || 'YOUR_SENDER_ID';
        const debugLogs = this.config.enableDebugLogs ? 'true' : 'false';

        let initCode = `
    // XtremePush SDK Initialization
    try {
        PushConnector.Builder builder = new PushConnector.Builder("${appKey}", "${senderId}")
            .turnOnDebugLogs(${debugLogs})`;

        if (this.config.serverUrl) {
            initCode += `\n            .setServerUrl("${this.config.serverUrl}")`;
        }
        if (this.config.enableGeo) {
            initCode += `\n            .setEnableGeo(true)`;
        }
        if (this.config.enableBeacons) {
            initCode += `\n            .setEnableBeacons(true)`;
        }

        initCode += `;
        builder.create(this);
        Log.d("MainApplication", "XtremePush SDK initialized successfully");
    } catch (Exception e) {
        Log.e("MainApplication", "Failed to initialize XtremePush: " + e.getMessage(), e);
    }
`;

        // Insert after super.onCreate()
        content = content.replace(
            /(super\.onCreate\s*\(\s*\)\s*;)/,
            `$1\n${initCode}`
        );

        if (!this.dryRun) {
            await fs.writeFile(filePath, content, 'utf8');
        }
        return true;
    }

    /**
     * Modify MainApplication.kt
     */
    async modifyMainApplicationKotlin(filePath, content) {
        // Add imports
        const importsToAdd = [
            'import ie.imobile.extremepush.PushConnector',
            'import android.util.Log'
        ];

        for (const imp of importsToAdd) {
            if (!content.includes(imp)) {
                content = content.replace(
                    /(package\s+[^\n]+\n)/,
                    `$1\n${imp}\n`
                );
            }
        }

        // Add RNXtremepushReactPackage to packages list
        // Support multiple patterns for different React Native versions

        // Pattern 1: New RN architecture (0.76+) - packageList = PackageList(this).packages.apply { ... }
        // This handles the new architecture where packages are in getDefaultReactHost()
        const newArchPattern = /(PackageList\(this\)\.packages\.apply\s*\{[^}]*)(\/\/[^\n]*\n\s*\})/;
        if (newArchPattern.test(content)) {
            content = content.replace(
                newArchPattern,
                `$1add(RNXtremepushReactPackage())\n          $2`
            );
        }
        // Pattern 2: New RN architecture variant - empty apply block
        else if (content.includes('PackageList(this).packages.apply {') && !content.includes('RNXtremepushReactPackage')) {
            content = content.replace(
                /(PackageList\(this\)\.packages\.apply\s*\{\s*\n)(\s*\})/,
                `$1          add(RNXtremepushReactPackage())\n$2`
            );
        }
        // Pattern 3: Old style - val packages = PackageList(this).packages
        else if (content.includes('PackageList(this).packages') && !content.includes('.apply')) {
            content = content.replace(
                /(val\s+packages\s*=\s*PackageList\(this\)\.packages)/,
                `$1.apply { add(RNXtremepushReactPackage()) }`
            );
        }
        // Pattern 4: getPackages() override method
        else if (content.includes('override fun getPackages()')) {
            content = content.replace(
                /(PackageList\(this\)\.packages)/,
                `$1.apply { add(RNXtremepushReactPackage()) }`
            );
        }

        // Add SDK initialization in onCreate
        const appKey = this.config.androidAppKey || this.config.applicationKey || 'YOUR_APP_KEY';
        const senderId = this.config.googleSenderId || 'YOUR_SENDER_ID';
        const debugLogs = this.config.enableDebugLogs ? 'true' : 'false';

        let initCode = `
        // XtremePush SDK Initialization
        try {
            val builder = PushConnector.Builder("${appKey}", "${senderId}")
                .turnOnDebugLogs(${debugLogs})`;

        if (this.config.serverUrl) {
            initCode += `\n                .setServerUrl("${this.config.serverUrl}")`;
        }
        if (this.config.enableGeo) {
            initCode += `\n                .setEnableGeo(true)`;
        }
        if (this.config.enableBeacons) {
            initCode += `\n                .setEnableBeacons(true)`;
        }

        initCode += `
            builder.create(this)
            Log.d("MainApplication", "XtremePush SDK initialized successfully")
        } catch (e: Exception) {
            Log.e("MainApplication", "Failed to initialize XtremePush: \${e.message}", e)
        }
`;

        // Insert after super.onCreate()
        content = content.replace(
            /(super\.onCreate\s*\(\s*\))/,
            `$1\n${initCode}`
        );

        if (!this.dryRun) {
            await fs.writeFile(filePath, content, 'utf8');
        }
        return true;
    }

    // =========================================================================
    // NATIVE MODULE FILE COPYING
    // =========================================================================

    /**
     * Copy native module files to the project
     * Replaces package declaration with the correct package name
     */
    async copyNativeModuleFiles(config) {
        if (!this.projectInfo.androidPackage) {
            this.results.errors.push('Cannot copy native modules: Android package name not detected');
            return;
        }

        const targetDir = path.join(
            this.projectInfo.paths.android,
            'app', 'src', 'main', 'java',
            this.projectInfo.androidPackagePath
        );

        const templateDir = path.join(__dirname, '..', '..', 'templates', 'android');

        // Ensure target directory exists
        if (!this.dryRun) {
            await fs.ensureDir(targetDir);
        }

        const files = [
            { source: 'RNXtremepushReactModule.java', target: 'RNXtremepushReactModule.java' },
            { source: 'RNXtremepushReactPackage.java', target: 'RNXtremepushReactPackage.java' }
        ];

        for (const file of files) {
            const sourcePath = path.join(templateDir, file.source);
            const targetPath = path.join(targetDir, file.target);

            // Check if source exists
            if (!await fs.pathExists(sourcePath)) {
                this.results.errors.push(`Template file not found: ${file.source}`);
                continue;
            }

            // Check if target already exists
            if (await fs.pathExists(targetPath)) {
                console.log(chalk.gray(`  ⏭  Skipped ${file.target} (already exists)`));
                this.results.skipped.push(targetPath);
                continue;
            }

            // Read, transform, and write
            let content = await fs.readFile(sourcePath, 'utf8');

            // Replace package declaration
            content = content.replace(
                /package\s+[^;]+;/,
                `package ${this.projectInfo.androidPackage};`
            );

            if (!this.dryRun) {
                await fs.writeFile(targetPath, content, 'utf8');
            }

            this.results.filesCreated.push(targetPath);
            console.log(chalk.green(`  ✓ Created: ${file.target}`));
        }
    }

    // =========================================================================
    // HELPER METHODS
    // =========================================================================

    /**
     * Find MainActivity file if not detected by ProjectDetector
     */
    async findMainActivity() {
        const basePath = path.join(
            this.projectInfo.paths.android,
            'app', 'src', 'main', 'java',
            this.projectInfo.androidPackagePath
        );

        const kotlinPath = path.join(basePath, 'MainActivity.kt');
        const javaPath = path.join(basePath, 'MainActivity.java');

        if (await fs.pathExists(kotlinPath)) return kotlinPath;
        if (await fs.pathExists(javaPath)) return javaPath;

        // Try kotlin source set
        const kotlinBasePath = path.join(
            this.projectInfo.paths.android,
            'app', 'src', 'main', 'kotlin',
            this.projectInfo.androidPackagePath
        );
        const kotlinAltPath = path.join(kotlinBasePath, 'MainActivity.kt');
        if (await fs.pathExists(kotlinAltPath)) return kotlinAltPath;

        return null;
    }

    /**
     * Find MainApplication file if not detected by ProjectDetector
     */
    async findMainApplication() {
        const basePath = path.join(
            this.projectInfo.paths.android,
            'app', 'src', 'main', 'java',
            this.projectInfo.androidPackagePath
        );

        const kotlinPath = path.join(basePath, 'MainApplication.kt');
        const javaPath = path.join(basePath, 'MainApplication.java');

        if (await fs.pathExists(kotlinPath)) return kotlinPath;
        if (await fs.pathExists(javaPath)) return javaPath;

        // Try kotlin source set
        const kotlinBasePath = path.join(
            this.projectInfo.paths.android,
            'app', 'src', 'main', 'kotlin',
            this.projectInfo.androidPackagePath
        );
        const kotlinAltPath = path.join(kotlinBasePath, 'MainApplication.kt');
        if (await fs.pathExists(kotlinAltPath)) return kotlinAltPath;

        return null;
    }

    /**
     * Check and report warnings (e.g., missing google-services.json)
     */
    async checkWarnings(warnings) {
        if (!warnings) return;

        for (const warning of warnings) {
            if (warning.id === 'google_services_json') {
                const googleServicesPath = path.join(
                    this.projectInfo.paths.android,
                    'app',
                    'google-services.json'
                );

                if (!await fs.pathExists(googleServicesPath)) {
                    this.results.warnings.push(warning.message);
                    console.log(chalk.yellow(`\n  ⚠️  ${warning.message}`));
                }
            }
        }
    }

    /**
     * Record injection result in results object
     */
    recordResult(result) {
        if (!result) return;

        if (result.success && !result.skipped) {
            if (!this.results.filesModified.includes(result.filePath)) {
                this.results.filesModified.push(result.filePath);
            }
        } else if (result.skipped) {
            if (!this.results.skipped.includes(result.filePath)) {
                this.results.skipped.push(result.filePath);
            }
        } else if (!result.success) {
            this.results.errors.push(`${result.filePath}: ${result.reason}`);
        }
    }
}

module.exports = AndroidIntegrator;
