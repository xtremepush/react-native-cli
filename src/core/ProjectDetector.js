/**
 * ProjectDetector
 *
 * Detects React Native project structure and extracts:
 * - Project name
 * - Android package name
 * - iOS bundle identifier
 * - Project paths
 * - Language preferences (Java/Kotlin, Swift/Obj-C)
 */

const fs = require('fs-extra');
const path = require('path');
const plist = require('plist');

class ProjectDetector {
    /**
     * Detect project information from the given root directory
     *
     * @param {string} projectRoot - Project root directory
     * @returns {Object} Project information
     */
    async detect(projectRoot) {
        const info = {
            isValid: false,
            projectRoot,
            name: '',
            hasAndroid: false,
            hasIOS: false,
            androidPackage: '',
            androidPackagePath: '',
            androidLanguage: 'java', // 'java' or 'kotlin'
            iosBundleId: '',
            iosProjectName: '',
            iosLanguage: 'objc', // 'objc' or 'swift'
            paths: {}
        };

        // Check for package.json (React Native project indicator)
        const packageJsonPath = path.join(projectRoot, 'package.json');
        if (!await fs.pathExists(packageJsonPath)) {
            return info;
        }

        try {
            const packageJson = await fs.readJson(packageJsonPath);
            info.name = packageJson.name || '';

            // Check for React Native dependency
            const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
            if (!deps['react-native']) {
                return info;
            }
        } catch (error) {
            return info;
        }

        info.isValid = true;

        // Detect Android project
        const androidPath = path.join(projectRoot, 'android');
        if (await fs.pathExists(androidPath)) {
            info.hasAndroid = true;
            info.paths.android = androidPath;
            await this.detectAndroidDetails(info);
        }

        // Detect iOS project
        const iosPath = path.join(projectRoot, 'ios');
        if (await fs.pathExists(iosPath)) {
            info.hasIOS = true;
            info.paths.ios = iosPath;
            await this.detectIOSDetails(info);
        }

        return info;
    }

    /**
     * Detect Android project details
     *
     * @param {Object} info - Project info object to populate
     */
    async detectAndroidDetails(info) {
        const androidPath = info.paths.android;

        // Try to get package name from app/build.gradle
        const appBuildGradlePath = path.join(androidPath, 'app', 'build.gradle');
        if (await fs.pathExists(appBuildGradlePath)) {
            info.paths.androidAppBuildGradle = appBuildGradlePath;

            try {
                const content = await fs.readFile(appBuildGradlePath, 'utf8');

                // Extract applicationId
                const appIdMatch = content.match(/applicationId\s+["']([^"']+)["']/);
                if (appIdMatch) {
                    info.androidPackage = appIdMatch[1];
                    info.androidPackagePath = info.androidPackage.replace(/\./g, '/');
                }

                // Extract namespace (newer Gradle)
                if (!info.androidPackage) {
                    const namespaceMatch = content.match(/namespace\s+["']([^"']+)["']/);
                    if (namespaceMatch) {
                        info.androidPackage = namespaceMatch[1];
                        info.androidPackagePath = info.androidPackage.replace(/\./g, '/');
                    }
                }
            } catch (error) {
                // Continue with other detection methods
            }
        }

        // Set other Android paths
        info.paths.androidBuildGradle = path.join(androidPath, 'build.gradle');
        info.paths.androidSettingsGradle = path.join(androidPath, 'settings.gradle');
        info.paths.androidManifest = path.join(androidPath, 'app', 'src', 'main', 'AndroidManifest.xml');

        // Detect language (Kotlin vs Java)
        if (info.androidPackage) {
            const javaMainPath = path.join(androidPath, 'app', 'src', 'main', 'java', info.androidPackagePath);
            const kotlinMainPath = path.join(androidPath, 'app', 'src', 'main', 'kotlin', info.androidPackagePath);

            // Check for Kotlin MainActivity
            const kotlinMainActivity = path.join(kotlinMainPath, 'MainActivity.kt');
            const javaMainActivity = path.join(javaMainPath, 'MainActivity.java');

            if (await fs.pathExists(kotlinMainActivity)) {
                info.androidLanguage = 'kotlin';
                info.paths.androidMainActivity = kotlinMainActivity;
                info.paths.androidSourcePath = kotlinMainPath;
            } else if (await fs.pathExists(javaMainActivity)) {
                info.androidLanguage = 'java';
                info.paths.androidMainActivity = javaMainActivity;
                info.paths.androidSourcePath = javaMainPath;
            } else {
                // Default to java path
                info.paths.androidSourcePath = javaMainPath;
            }

            // Detect MainApplication
            const kotlinMainApp = path.join(kotlinMainPath, 'MainApplication.kt');
            const javaMainApp = path.join(javaMainPath, 'MainApplication.java');

            if (await fs.pathExists(kotlinMainApp)) {
                info.paths.androidMainApplication = kotlinMainApp;
                info.androidLanguage = 'kotlin'; // Override if MainApplication is Kotlin
            } else if (await fs.pathExists(javaMainApp)) {
                info.paths.androidMainApplication = javaMainApp;
            }
        }
    }

    /**
     * Detect iOS project details
     *
     * @param {Object} info - Project info object to populate
     */
    async detectIOSDetails(info) {
        const iosPath = info.paths.ios;

        // Find .xcodeproj directory to get project name
        const files = await fs.readdir(iosPath);
        const xcodeproj = files.find(f => f.endsWith('.xcodeproj'));

        if (xcodeproj) {
            info.iosProjectName = xcodeproj.replace('.xcodeproj', '');
            info.paths.iosXcodeproj = path.join(iosPath, xcodeproj);
            info.paths.iosPbxproj = path.join(iosPath, xcodeproj, 'project.pbxproj');
        }

        // Set Podfile path
        info.paths.iosPodfile = path.join(iosPath, 'Podfile');

        if (info.iosProjectName) {
            const projectDir = path.join(iosPath, info.iosProjectName);

            // Info.plist path
            info.paths.iosInfoPlist = path.join(projectDir, 'Info.plist');

            // Try to get bundle ID from Info.plist
            if (await fs.pathExists(info.paths.iosInfoPlist)) {
                try {
                    const plistContent = await fs.readFile(info.paths.iosInfoPlist, 'utf8');
                    const parsed = plist.parse(plistContent);
                    info.iosBundleId = parsed.CFBundleIdentifier || '';

                    // Handle $(PRODUCT_BUNDLE_IDENTIFIER) placeholder
                    if (info.iosBundleId.includes('$(')) {
                        // Try to get from pbxproj
                        info.iosBundleId = await this.getBundleIdFromPbxproj(info);
                    }
                } catch (error) {
                    // Continue without bundle ID
                }
            }

            // Detect AppDelegate language
            const swiftAppDelegate = path.join(projectDir, 'AppDelegate.swift');
            const objcAppDelegate = path.join(projectDir, 'AppDelegate.m');
            const objcAppDelegateHeader = path.join(projectDir, 'AppDelegate.h');

            if (await fs.pathExists(swiftAppDelegate)) {
                info.iosLanguage = 'swift';
                info.paths.iosAppDelegate = swiftAppDelegate;
            } else if (await fs.pathExists(objcAppDelegate)) {
                info.iosLanguage = 'objc';
                info.paths.iosAppDelegate = objcAppDelegate;
                info.paths.iosAppDelegateHeader = objcAppDelegateHeader;
            }

            // Entitlements path
            const entitlementsPath = path.join(projectDir, `${info.iosProjectName}.entitlements`);
            info.paths.iosEntitlements = entitlementsPath;
        }
    }

    /**
     * Try to extract bundle ID from pbxproj file
     *
     * @param {Object} info - Project info object
     * @returns {string} Bundle identifier or empty string
     */
    async getBundleIdFromPbxproj(info) {
        if (!info.paths.iosPbxproj || !await fs.pathExists(info.paths.iosPbxproj)) {
            return '';
        }

        try {
            const content = await fs.readFile(info.paths.iosPbxproj, 'utf8');

            // Look for PRODUCT_BUNDLE_IDENTIFIER in build settings
            const match = content.match(/PRODUCT_BUNDLE_IDENTIFIER\s*=\s*["']?([^"';\n]+)["']?/);
            if (match) {
                // Return first non-variable match
                const bundleId = match[1];
                if (!bundleId.includes('$(')) {
                    return bundleId;
                }
            }

            // Fallback: use project name as bundle ID base
            return `com.example.${info.iosProjectName?.toLowerCase() || 'app'}`;
        } catch (error) {
            return '';
        }
    }

    /**
     * Get the file extension for the detected language
     *
     * @param {string} platform - 'android' or 'ios'
     * @param {Object} info - Project info
     * @returns {string} File extension ('java', 'kt', 'swift', 'm')
     */
    getFileExtension(platform, info) {
        if (platform === 'android') {
            return info.androidLanguage === 'kotlin' ? 'kt' : 'java';
        } else if (platform === 'ios') {
            return info.iosLanguage === 'swift' ? 'swift' : 'm';
        }
        return '';
    }

    /**
     * Resolve a path template with project info
     *
     * @param {string} template - Path template (e.g., "android/app/src/main/java/{{packagePath}}/MainActivity.{{ext}}")
     * @param {Object} info - Project info
     * @param {string} platform - 'android' or 'ios'
     * @returns {string} Resolved path
     */
    resolvePath(template, info, platform) {
        let resolved = template;

        // Replace common placeholders
        resolved = resolved.replace(/\{\{packagePath\}\}/g, info.androidPackagePath || '');
        resolved = resolved.replace(/\{\{packageName\}\}/g, info.androidPackage || '');
        resolved = resolved.replace(/\{\{projectName\}\}/g, info.iosProjectName || info.name || '');
        resolved = resolved.replace(/\{\{bundleIdentifier\}\}/g, info.iosBundleId || '');

        // Replace extension placeholder
        const ext = this.getFileExtension(platform, info);
        resolved = resolved.replace(/\{\{ext\}\}/g, ext);

        // Make absolute
        if (!path.isAbsolute(resolved)) {
            resolved = path.join(info.projectRoot, resolved);
        }

        return resolved;
    }
}

module.exports = ProjectDetector;
