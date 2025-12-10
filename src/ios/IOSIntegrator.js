/**
 * IOSIntegrator - Production-Ready iOS Integration
 *
 * Handles all iOS-specific integration tasks:
 * - Info.plist modifications
 * - Entitlements configuration
 * - AppDelegate modifications (Swift & Obj-C)
 * - Podfile modifications
 * - Native module file copying
 * - Notification Service Extension creation
 *
 * @version 1.0.0
 */

const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');
const plist = require('plist');
const xcode = require('xcode');

const ContentInjector = require('../utils/content-injector');
const ConfigManager = require('../core/ConfigManager');

// Constants
const NSE_TARGET_NAME = 'XtremePushNotificationServiceExtension';
const IPHONEOS_DEPLOYMENT_TARGET = '15.0';
const SWIFT_VERSION = '5.0';
const TARGETED_DEVICE_FAMILY = '"1,2"';

class IOSIntegrator {
    constructor(config, projectInfo, dryRun = false) {
        this.config = config;
        this.projectInfo = projectInfo;
        this.dryRun = dryRun;
        this.injector = new ContentInjector({ dryRun, verbose: true });
        this.configManager = new ConfigManager();
        this.configManager.config = config;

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
     * Run full iOS integration
     */
    async integrate() {
        console.log(chalk.cyan('\n📱 iOS Integration'));
        console.log(chalk.gray('─'.repeat(50)));

        try {
            // Step 1: Modify Info.plist
            console.log(chalk.gray('\n  Step 1/7: Configuring Info.plist...'));
            await this.modifyInfoPlist();

            // Step 2: Modify/Create Entitlements
            console.log(chalk.gray('\n  Step 2/7: Configuring Entitlements...'));
            await this.modifyEntitlements();

            // Step 3: Modify AppDelegate
            console.log(chalk.gray('\n  Step 3/7: Modifying AppDelegate...'));
            await this.modifyAppDelegate();

            // Step 4: Modify Podfile
            console.log(chalk.gray('\n  Step 4/7: Configuring Podfile...'));
            await this.modifyPodfile();

            // Step 5: Copy native module files
            console.log(chalk.gray('\n  Step 5/7: Copying bridge module files...'));
            await this.copyNativeModuleFiles();

            // Step 6: Create Service Extension (if enabled)
            if (this.config.enableRichMedia) {
                console.log(chalk.gray('\n  Step 6/7: Creating Notification Service Extension...'));
                await this.createServiceExtension();
            } else {
                console.log(chalk.gray('\n  Step 6/7: Skipping Service Extension (not enabled)'));
            }

            // Step 7: Copy certificate (if pinning enabled)
            if (this.config.enablePinning && this.config.certificatePath) {
                console.log(chalk.gray('\n  Step 7/7: Copying SSL certificate...'));
                await this.copyCertificate();
            } else {
                console.log(chalk.gray('\n  Step 7/7: Skipping certificate (pinning not enabled)'));
            }

            // Final: Check warnings
            await this.checkWarnings();

            // Summary
            console.log(chalk.gray('\n' + '─'.repeat(50)));
            console.log(chalk.green('  ✓ iOS integration complete!'));
            console.log(chalk.gray(`    Modified: ${this.results.filesModified.length} files`));
            console.log(chalk.gray(`    Created: ${this.results.filesCreated.length} files`));
            if (this.results.warnings.length > 0) {
                console.log(chalk.yellow(`    Warnings: ${this.results.warnings.length}`));
            }

        } catch (error) {
            this.results.success = false;
            this.results.errors.push(error.message);
            console.log(chalk.red(`\n  ✗ iOS integration failed: ${error.message}`));
        }

        return this.results;
    }

    /**
     * Verify iOS integration status
     */
    async verify() {
        const checks = [];

        // Check Info.plist
        if (this.projectInfo.paths.iosInfoPlist) {
            checks.push(await this.verifyPlistKey(
                this.projectInfo.paths.iosInfoPlist,
                'UIBackgroundModes',
                'Info.plist - Background Modes'
            ));
        }

        // Check Entitlements
        if (this.projectInfo.paths.iosEntitlements) {
            checks.push(await this.verifyPlistKey(
                this.projectInfo.paths.iosEntitlements,
                'aps-environment',
                'Entitlements - APS Environment'
            ));
        }

        // Check AppDelegate
        if (this.projectInfo.paths.iosAppDelegate) {
            checks.push(await this.verifyFile(
                this.projectInfo.paths.iosAppDelegate,
                'XPush',
                'AppDelegate - XPush import'
            ));
            checks.push(await this.verifyFile(
                this.projectInfo.paths.iosAppDelegate,
                'setAppKey',
                'AppDelegate - SDK initialization'
            ));
        }

        // Check Podfile
        if (this.projectInfo.paths.iosPodfile) {
            checks.push(await this.verifyFile(
                this.projectInfo.paths.iosPodfile,
                'Xtremepush-iOS-SDK',
                'Podfile - XtremePush SDK'
            ));
            checks.push(await this.verifyFile(
                this.projectInfo.paths.iosPodfile,
                'react-native-xtremepush',
                'Podfile - Bridge Module'
            ));
        }

        // Check bridge module
        const bridgeModulePath = path.join(this.projectInfo.paths.ios, 'react-native-xtremepush', 'RNXtremepushReact.m');
        checks.push(await this.verifyFile(
            bridgeModulePath,
            null,
            'Bridge Module - RNXtremepushReact',
            true // Just check existence
        ));

        // Check Service Extension (if enabled)
        if (this.config.enableRichMedia) {
            const nsePath = path.join(this.projectInfo.paths.ios, NSE_TARGET_NAME, 'NotificationService.swift');
            checks.push(await this.verifyFile(
                nsePath,
                null,
                'Service Extension - NotificationService.swift',
                true
            ));
        }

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

    async verifyFile(filePath, marker, name, existenceOnly = false) {
        if (existenceOnly) {
            const exists = await fs.pathExists(filePath);
            return { name, passed: exists, filePath };
        }
        const result = await this.injector.checkMarker(filePath, marker);
        return { name, passed: result.exists, filePath };
    }

    async verifyPlistKey(filePath, key, name) {
        try {
            if (!await fs.pathExists(filePath)) {
                return { name, passed: false, filePath };
            }
            const content = await fs.readFile(filePath, 'utf8');
            const parsed = plist.parse(content);
            return { name, passed: !!parsed[key], filePath };
        } catch (error) {
            return { name, passed: false, filePath };
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // STEP 1: Info.plist Modification
    // ═══════════════════════════════════════════════════════════════════════════

    async modifyInfoPlist() {
        const filePath = this.projectInfo.paths.iosInfoPlist;

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('Info.plist not found');
            console.log(chalk.yellow('    ⚠️  Info.plist not found'));
            return;
        }

        try {
            const content = await fs.readFile(filePath, 'utf8');
            const parsed = plist.parse(content);
            let modified = false;

            // Add UIBackgroundModes for remote-notification
            if (!parsed.UIBackgroundModes) {
                parsed.UIBackgroundModes = [];
            }
            if (!parsed.UIBackgroundModes.includes('remote-notification')) {
                parsed.UIBackgroundModes.push('remote-notification');
                modified = true;
            }

            // Add usage descriptions (only if missing)
            const usageDescriptions = {
                'NSBluetoothPeripheralUsageDescription':
                    'This app uses Bluetooth to connect to nearby beacons for enhanced location services.',
                'NSLocationWhenInUseUsageDescription':
                    'This app needs location access to provide location-based notifications and services.',
                'NSLocationAlwaysAndWhenInUseUsageDescription':
                    'This app needs location access to provide location-based notifications and services.'
            };

            for (const [key, value] of Object.entries(usageDescriptions)) {
                if (!parsed[key]) {
                    parsed[key] = value;
                    modified = true;
                }
            }

            if (modified) {
                const newContent = plist.build(parsed);
                if (!this.dryRun) {
                    await fs.writeFile(filePath, newContent, 'utf8');
                }
                this.results.filesModified.push(filePath);
                console.log(chalk.green('    ✓ Modified: Info.plist'));
                console.log(chalk.gray('      - Added UIBackgroundModes: remote-notification'));
                console.log(chalk.gray('      - Added usage descriptions'));
            } else {
                this.results.skipped.push(filePath);
                console.log(chalk.gray('    ⏭  Skipped Info.plist (no changes needed)'));
            }

        } catch (error) {
            this.results.errors.push(`Info.plist: ${error.message}`);
            console.log(chalk.red(`    ✗ Error: ${error.message}`));
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // STEP 2: Entitlements Modification
    // ═══════════════════════════════════════════════════════════════════════════

    async modifyEntitlements() {
        let filePath = this.projectInfo.paths.iosEntitlements;

        // If entitlements file doesn't exist, we need to create it
        if (!filePath) {
            filePath = path.join(
                this.projectInfo.paths.ios,
                this.projectInfo.iosProjectName,
                `${this.projectInfo.iosProjectName}.entitlements`
            );
        }

        try {
            let parsed = {};
            const fileExists = await fs.pathExists(filePath);

            if (fileExists) {
                const content = await fs.readFile(filePath, 'utf8');
                parsed = plist.parse(content);
            }

            let modified = false;

            // Add aps-environment
            const apsEnvironment = this.config.apsEnvironment || 'development';
            if (parsed['aps-environment'] !== apsEnvironment) {
                parsed['aps-environment'] = apsEnvironment;
                modified = true;
            }

            // Add App Groups (required for Service Extension communication)
            if (this.config.enableRichMedia) {
                const APP_GROUP_KEY = 'com.apple.security.application-groups';
                if (!parsed[APP_GROUP_KEY]) {
                    parsed[APP_GROUP_KEY] = [];
                }

                const appGroupId = `group.${this.projectInfo.iosBundleId}.xtremepush`;
                if (!parsed[APP_GROUP_KEY].includes(appGroupId)) {
                    parsed[APP_GROUP_KEY].push(appGroupId);
                    modified = true;
                }
            }

            if (modified || !fileExists) {
                const newContent = plist.build(parsed);
                if (!this.dryRun) {
                    await fs.ensureDir(path.dirname(filePath));
                    await fs.writeFile(filePath, newContent, 'utf8');
                }

                if (fileExists) {
                    this.results.filesModified.push(filePath);
                    console.log(chalk.green(`    ✓ Modified: ${path.basename(filePath)}`));
                } else {
                    this.results.filesCreated.push(filePath);
                    console.log(chalk.green(`    ✓ Created: ${path.basename(filePath)}`));
                }
                console.log(chalk.gray(`      - aps-environment: ${apsEnvironment}`));
                if (this.config.enableRichMedia) {
                    console.log(chalk.gray(`      - App Groups configured for Service Extension`));
                }

                // Link entitlements file to Xcode project build settings
                await this.linkEntitlementsToXcodeProject(filePath);
            } else {
                this.results.skipped.push(filePath);
                console.log(chalk.gray('    ⏭  Skipped entitlements (no changes needed)'));
            }

        } catch (error) {
            this.results.errors.push(`Entitlements: ${error.message}`);
            console.log(chalk.red(`    ✗ Error: ${error.message}`));
        }
    }

    /**
     * Link entitlements file to Xcode project build settings
     * Adds CODE_SIGN_ENTITLEMENTS to both Debug and Release configurations
     */
    async linkEntitlementsToXcodeProject(entitlementsFilePath) {
        const pbxprojPath = this.projectInfo.paths.iosPbxproj;

        if (!pbxprojPath || !await fs.pathExists(pbxprojPath)) {
            this.results.warnings.push('project.pbxproj not found - Entitlements may need manual Xcode setup');
            console.log(chalk.yellow('    ⚠️  project.pbxproj not found - link entitlements manually in Xcode'));
            return;
        }

        if (this.dryRun) {
            console.log(chalk.yellow('    [DRY RUN] Would link entitlements to Xcode project'));
            return;
        }

        try {
            let pbxContent = await fs.readFile(pbxprojPath, 'utf8');

            // Calculate the relative path for CODE_SIGN_ENTITLEMENTS
            // Format: <ProjectName>/<ProjectName>.entitlements
            const entitlementsRelativePath = `${this.projectInfo.iosProjectName}/${path.basename(entitlementsFilePath)}`;

            // Check if CODE_SIGN_ENTITLEMENTS is already set
            if (pbxContent.includes('CODE_SIGN_ENTITLEMENTS')) {
                console.log(chalk.gray('    ⏭  CODE_SIGN_ENTITLEMENTS already configured in Xcode project'));
                return;
            }

            // Find all buildSettings blocks for the main target and add CODE_SIGN_ENTITLEMENTS
            // We need to add it after CLANG_ENABLE_MODULES or another early build setting
            // Pattern: Look for buildSettings blocks that contain INFOPLIST_FILE (target-specific configs)

            const buildSettingsPattern = /(buildSettings\s*=\s*\{[^}]*INFOPLIST_FILE\s*=\s*[^;]+;)/g;
            let modified = false;

            pbxContent = pbxContent.replace(buildSettingsPattern, (match) => {
                // Check if this block already has CODE_SIGN_ENTITLEMENTS
                if (match.includes('CODE_SIGN_ENTITLEMENTS')) {
                    return match;
                }

                // Add CODE_SIGN_ENTITLEMENTS after CLANG_ENABLE_MODULES if present, otherwise after opening brace
                if (match.includes('CLANG_ENABLE_MODULES')) {
                    modified = true;
                    return match.replace(
                        /(CLANG_ENABLE_MODULES\s*=\s*[^;]+;)/,
                        `$1\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = ${entitlementsRelativePath};`
                    );
                } else {
                    // Fallback: add after buildSettings = {
                    modified = true;
                    return match.replace(
                        /(buildSettings\s*=\s*\{)/,
                        `$1\n\t\t\t\tCODE_SIGN_ENTITLEMENTS = ${entitlementsRelativePath};`
                    );
                }
            });

            if (modified) {
                await fs.writeFile(pbxprojPath, pbxContent, 'utf8');
                if (!this.results.filesModified.includes(pbxprojPath)) {
                    this.results.filesModified.push(pbxprojPath);
                }
                console.log(chalk.green('    ✓ Linked entitlements to Xcode project build settings'));
            } else {
                console.log(chalk.gray('    ⏭  No build configurations found to update'));
            }

        } catch (error) {
            this.results.warnings.push(`Failed to link entitlements to Xcode project: ${error.message}`);
            console.log(chalk.yellow(`    ⚠️  Could not link entitlements to Xcode: ${error.message}`));
            console.log(chalk.gray('      You may need to manually add CODE_SIGN_ENTITLEMENTS in Xcode.'));
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // STEP 3: AppDelegate Modification
    // ═══════════════════════════════════════════════════════════════════════════

    async modifyAppDelegate() {
        const filePath = this.projectInfo.paths.iosAppDelegate;

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('AppDelegate not found');
            console.log(chalk.yellow('    ⚠️  AppDelegate not found'));
            return;
        }

        const isSwift = this.projectInfo.iosLanguage === 'swift';
        console.log(chalk.gray(`    Detected language: ${isSwift ? 'Swift' : 'Objective-C'}`));

        try {
            let content = await fs.readFile(filePath, 'utf8');

            // Check idempotency
            if (content.includes('XPush.setAppKey') || content.includes('[XPush setAppKey:')) {
                console.log(chalk.gray('    ⏭  Skipped AppDelegate (already configured)'));
                this.results.skipped.push(filePath);
                return;
            }

            if (isSwift) {
                content = await this.modifyAppDelegateSwift(filePath, content);
            } else {
                content = await this.modifyAppDelegateObjC(filePath, content);
            }

            if (!this.dryRun) {
                await fs.writeFile(filePath, content, 'utf8');
            }
            this.results.filesModified.push(filePath);
            console.log(chalk.green('    ✓ Modified: AppDelegate'));

        } catch (error) {
            this.results.errors.push(`AppDelegate: ${error.message}`);
            console.log(chalk.red(`    ✗ Error: ${error.message}`));
        }
    }

    async modifyAppDelegateSwift(filePath, content) {
        const appKey = this.config.iosAppKey || this.config.applicationKey;
        const serverUrl = this.config.serverUrl ||
            (this.config.useUsServer ? this.config.usServerUrl : null);

        // Add import
        if (!content.includes('import XPush')) {
            // Find import section (after other imports like Expo, React, etc.)
            const lastImportMatch = content.match(/^import\s+\w+.*$/gm);
            if (lastImportMatch && lastImportMatch.length > 0) {
                const lastImport = lastImportMatch[lastImportMatch.length - 1];
                content = content.replace(lastImport, `${lastImport}\nimport XPush`);
            } else {
                // Fallback: add at the top
                content = 'import XPush\n' + content;
            }
        }

        // Build initialization code
        let initCode = `
    // XtremePush initialization (from xtremepush.config.js)
    XPush.setAppKey("${appKey}")`;

        if (serverUrl) {
            initCode += `
    XPush.setServerURL("${serverUrl}")`;
        }

        if (this.config.enablePinning && this.config.certificatePath) {
            const certFileName = path.basename(this.config.certificatePath, path.extname(this.config.certificatePath));
            const certFileExt = path.extname(this.config.certificatePath).slice(1);
            initCode += `

    // Configure SSL Certificate Pinning
    if let certPath = Bundle.main.path(forResource: "${certFileName}", ofType: "${certFileExt}") {
      XPush.setServerExpectedCertificateFromFile(certPath)
    }`;
        }

        initCode += `

    // Request push notification permissions
    XPush.register(forRemoteNotificationTypes: [.alert, .badge, .sound])

    #if DEBUG
    XPush.setShouldShowDebugLogs(true)
    XPush.setSandboxModeEnabled(true)
    #endif

    // Capture notification payload if app was launched from push notification
    if let notificationPayload = launchOptions?[UIApplication.LaunchOptionsKey.remoteNotification] as? [AnyHashable: Any] {
      UserDefaults.standard.set(notificationPayload, forKey: "XPushInitialNotification")
    }

    XPush.applicationDidFinishLaunching(options: launchOptions)
`;

        // Detect AppDelegate architecture type
        // React Native 0.82+ uses UIResponder directly (no superclass with application methods)
        // Expo/older RN uses RCTAppDelegate subclass (has super.application calls)
        const isExpoStyle = content.includes('ExpoAppDelegate') || content.includes('RCTAppDelegate');
        const hasReturnSuper = /return\s+super\.application\(application,\s*didFinishLaunchingWithOptions:\s*launchOptions\)/.test(content);

        let injected = false;

        if (hasReturnSuper) {
            // Expo / older RN style: inject before return super.application(...)
            const returnPattern = /return\s+super\.application\(application,\s*didFinishLaunchingWithOptions:\s*launchOptions\)/;
            content = content.replace(returnPattern, initCode + '\n    return super.application(application, didFinishLaunchingWithOptions: launchOptions)');
            injected = true;
        } else {
            // React Native 0.82+ style: AppDelegate extends UIResponder
            // Find didFinishLaunchingWithOptions and inject after the opening brace
            // Look for patterns like:
            // func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: ...) -> Bool {
            const didFinishPattern = /(func\s+application\s*\(\s*_\s+application:\s*UIApplication\s*,\s*didFinishLaunchingWithOptions\s+launchOptions:[^)]+\)\s*->\s*Bool\s*\{)/;
            if (didFinishPattern.test(content)) {
                content = content.replace(didFinishPattern, '$1' + initCode);
                injected = true;
            }
        }

        if (!injected) {
            // Fallback: try to find return true in didFinishLaunchingWithOptions and inject before it
            const returnTruePattern = /(func\s+application[^{]+didFinishLaunchingWithOptions[^{]+\{[\s\S]*?)(return\s+true\s*$)/m;
            if (returnTruePattern.test(content)) {
                content = content.replace(returnTruePattern, '$1' + initCode + '\n    $2');
                injected = true;
            }
        }

        if (!injected) {
            console.log(chalk.yellow('      ⚠️  Could not find injection point in AppDelegate - manual setup may be required'));
        }

        // Add delegate methods if not present
        if (!content.includes('didRegisterForRemoteNotificationsWithDeviceToken')) {
            // Determine if we need override/super based on architecture
            let delegateMethods;

            if (isExpoStyle) {
                // Expo style: use override and super calls
                delegateMethods = `

  // XtremePush token registration delegate methods
  public override func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    XPush.applicationDidRegisterForRemoteNotifications(withDeviceToken: deviceToken)
    super.application(application, didRegisterForRemoteNotificationsWithDeviceToken: deviceToken)
  }

  public override func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    XPush.applicationDidFailToRegisterForRemoteNotificationsWithError(error)
    super.application(application, didFailToRegisterForRemoteNotificationsWithError: error)
  }`;
            } else {
                // React Native 0.82+ style: NO override, NO super (UIResponder doesn't have these methods)
                delegateMethods = `

  // XtremePush token registration delegate methods
  func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    XPush.applicationDidRegisterForRemoteNotifications(withDeviceToken: deviceToken)
  }

  func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    XPush.applicationDidFailToRegisterForRemoteNotificationsWithError(error)
  }`;
            }

            // Insert before the end of AppDelegate class (before ReactNativeDelegate class or end of file)
            const insertPattern = /(\n}\s*\n+(?:class\s+ReactNativeDelegate|@objc|$))/;
            if (insertPattern.test(content)) {
                content = content.replace(insertPattern, delegateMethods + '$1');
            } else {
                // Alternative: find the closing brace of AppDelegate class
                // Look for pattern: class AppDelegate ... { ... } followed by another class or end
                const appDelegateEndPattern = /(class\s+AppDelegate[^{]*\{[\s\S]*?)(\n}\s*\n+class\s+)/;
                if (appDelegateEndPattern.test(content)) {
                    content = content.replace(appDelegateEndPattern, '$1' + delegateMethods + '$2');
                } else {
                    // Last resort: find last closing brace
                    const lastBrace = content.lastIndexOf('}');
                    if (lastBrace > 0) {
                        content = content.slice(0, lastBrace) + delegateMethods + '\n' + content.slice(lastBrace);
                    }
                }
            }
        }

        return content;
    }

    async modifyAppDelegateObjC(filePath, content) {
        const appKey = this.config.iosAppKey || this.config.applicationKey;
        const serverUrl = this.config.serverUrl ||
            (this.config.useUsServer ? this.config.usServerUrl : null);

        // Add imports
        if (!content.includes('#import <XPush/XPush.h>')) {
            content = content.replace(
                '#import "AppDelegate.h"',
                '#import "AppDelegate.h"\n#import <XPush/XPush.h>\n#import "RNXtremepushReact.h"'
            );
        } else if (!content.includes('#import "RNXtremepushReact.h"')) {
            content = content.replace(
                '#import <XPush/XPush.h>',
                '#import <XPush/XPush.h>\n#import "RNXtremepushReact.h"'
            );
        }

        // Build initialization code
        let initCode = `
  // XtremePush initialization
  [XPush setAppKey:@"${appKey}"];`;

        if (serverUrl) {
            initCode += `
  [XPush setServerURL:@"${serverUrl}"];`;
        }

        if (this.config.enablePinning && this.config.certificatePath) {
            const certFileName = path.basename(this.config.certificatePath, path.extname(this.config.certificatePath));
            const certFileExt = path.extname(this.config.certificatePath).slice(1);
            initCode += `

  // Configure SSL Certificate Pinning
  NSString *certPath = [[NSBundle mainBundle] pathForResource:@"${certFileName}" ofType:@"${certFileExt}"];
  if (certPath) {
    [XPush setServerExpectedCertificateFromFile:certPath];
  }`;
        }

        initCode += `

  #if DEBUG
  [XPush setShouldShowDebugLogs:YES];
  [XPush setSandboxModeEnabled:YES];
  #endif

  // Capture notification payload if app was launched from push notification
  if (launchOptions[UIApplicationLaunchOptionsRemoteNotificationKey]) {
    NSDictionary *notificationPayload = launchOptions[UIApplicationLaunchOptionsRemoteNotificationKey];
    [RNXtremepushReact setInitialNotificationPayload:notificationPayload];
  }

  [XPush applicationDidFinishLaunchingWithOptions:launchOptions];

  // Request push notification permissions
  [XPush registerForRemoteNotificationTypes:XPNotificationType_Alert | XPNotificationType_Sound | XPNotificationType_Badge];
`;

        // Inject after didFinishLaunchingWithOptions opening brace
        const didFinishPattern = /-\s*\(BOOL\)application:\(UIApplication\s*\*\)application\s+didFinishLaunchingWithOptions:\(NSDictionary\s*\*\)launchOptions[^{]*\{\s*/;
        if (didFinishPattern.test(content)) {
            content = content.replace(didFinishPattern, (match) => match + initCode);
        }

        // Add delegate methods if not present
        if (!content.includes('didRegisterForRemoteNotificationsWithDeviceToken')) {
            const delegateMethods = `

// XtremePush token registration delegate methods
- (void)application:(UIApplication *)application didRegisterForRemoteNotificationsWithDeviceToken:(NSData *)deviceToken {
  [XPush applicationDidRegisterForRemoteNotificationsWithDeviceToken:deviceToken];
}

- (void)application:(UIApplication *)application didFailToRegisterForRemoteNotificationsWithError:(NSError *)error {
  [XPush applicationDidFailToRegisterForRemoteNotificationsWithError:error];
}
`;
            // Insert before @end
            content = content.replace(/@end\s*$/, delegateMethods + '\n@end');
        }

        return content;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // STEP 4: Podfile Modification
    // ═══════════════════════════════════════════════════════════════════════════

    async modifyPodfile() {
        const filePath = this.projectInfo.paths.iosPodfile;

        if (!filePath || !await fs.pathExists(filePath)) {
            this.results.warnings.push('Podfile not found');
            console.log(chalk.yellow('    ⚠️  Podfile not found'));
            return;
        }

        try {
            let content = await fs.readFile(filePath, 'utf8');
            let modified = false;

            // Add SDK and bridge module pods to main target
            if (!content.includes("pod 'Xtremepush-iOS-SDK'")) {
                // Find appropriate anchor
                const anchors = [
                    'use_expo_modules!',
                    'use_react_native!',
                    /target\s+['"][^'"]+['"]\s+do/
                ];

                let injected = false;
                for (const anchor of anchors) {
                    const pattern = anchor instanceof RegExp ? anchor : anchor;
                    if (typeof pattern === 'string' ? content.includes(pattern) : pattern.test(content)) {
                        const podLines = `\n  pod 'Xtremepush-iOS-SDK'\n  pod 'react-native-xtremepush', :path => './react-native-xtremepush'`;

                        if (typeof pattern === 'string') {
                            content = content.replace(pattern, pattern + podLines);
                        } else {
                            content = content.replace(pattern, (match) => match + podLines);
                        }
                        injected = true;
                        modified = true;
                        break;
                    }
                }

                if (!injected) {
                    this.results.warnings.push('Could not find anchor in Podfile to inject SDK');
                    console.log(chalk.yellow('    ⚠️  Could not find anchor in Podfile'));
                }
            } else if (!content.includes("pod 'react-native-xtremepush'")) {
                // SDK already present, just add bridge module
                content = content.replace(
                    "pod 'Xtremepush-iOS-SDK'",
                    "pod 'Xtremepush-iOS-SDK'\n  pod 'react-native-xtremepush', :path => './react-native-xtremepush'"
                );
                modified = true;
            }

            // Add Service Extension target (if enableRichMedia)
            if (this.config.enableRichMedia) {
                if (!content.includes(`target '${NSE_TARGET_NAME}'`)) {
                    const nseTarget = `

target '${NSE_TARGET_NAME}' do
  pod 'Xtremepush-iOS-SDK'
  use_frameworks! :linkage => podfile_properties['ios.useFrameworks'].to_sym if podfile_properties['ios.useFrameworks']
end`;
                    content += nseTarget;
                    modified = true;
                }
            }

            if (modified) {
                if (!this.dryRun) {
                    await fs.writeFile(filePath, content, 'utf8');
                }
                this.results.filesModified.push(filePath);
                console.log(chalk.green('    ✓ Modified: Podfile'));
                console.log(chalk.gray("      - Added pod 'Xtremepush-iOS-SDK'"));
                console.log(chalk.gray("      - Added pod 'react-native-xtremepush'"));
                if (this.config.enableRichMedia) {
                    console.log(chalk.gray(`      - Added ${NSE_TARGET_NAME} target`));
                }
            } else {
                this.results.skipped.push(filePath);
                console.log(chalk.gray('    ⏭  Skipped Podfile (already configured)'));
            }

        } catch (error) {
            this.results.errors.push(`Podfile: ${error.message}`);
            console.log(chalk.red(`    ✗ Error: ${error.message}`));
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // STEP 5: Native Module Files
    // ═══════════════════════════════════════════════════════════════════════════

    async copyNativeModuleFiles() {
        const targetDir = path.join(this.projectInfo.paths.ios, 'react-native-xtremepush');
        const templateDir = path.join(__dirname, '..', '..', 'templates', 'ios');

        try {
            // Ensure directory exists
            if (!this.dryRun) {
                await fs.ensureDir(targetDir);
            }

            const files = [
                { source: 'RNXtremepushReact.h', target: 'RNXtremepushReact.h' },
                { source: 'RNXtremepushReact.m', target: 'RNXtremepushReact.m' },
                { source: 'react-native-xtremepush.podspec', target: 'react-native-xtremepush.podspec' }
            ];

            const copiedFiles = [];

            for (const file of files) {
                const sourcePath = path.join(templateDir, file.source);
                const targetPath = path.join(targetDir, file.target);

                if (!await fs.pathExists(sourcePath)) {
                    this.results.warnings.push(`Template file not found: ${file.source}`);
                    console.log(chalk.yellow(`    ⚠️  Template not found: ${file.source}`));
                    continue;
                }

                const result = await this.injector.copyFile(sourcePath, targetPath);

                if (result.success && !result.skipped) {
                    this.results.filesCreated.push(targetPath);
                    copiedFiles.push(file.target);
                } else if (result.skipped) {
                    this.results.skipped.push(targetPath);
                    copiedFiles.push(file.target); // Still need to add to Xcode if not already
                }
            }

            console.log(chalk.green('    ✓ Bridge module files ready'));

            // Add bridge module files to Xcode project
            await this.addBridgeModuleToXcodeProject(targetDir, copiedFiles);

        } catch (error) {
            this.results.errors.push(`Native modules: ${error.message}`);
            console.log(chalk.red(`    ✗ Error: ${error.message}`));
        }
    }

    /**
     * Add bridge module files to Xcode project
     * This ensures the .h and .m files are compiled into the main app target
     */
    async addBridgeModuleToXcodeProject(bridgeModuleDir, files) {
        const pbxprojPath = this.projectInfo.paths.iosPbxproj;

        if (!pbxprojPath || !await fs.pathExists(pbxprojPath)) {
            this.results.warnings.push('project.pbxproj not found - Bridge module may need manual Xcode setup');
            console.log(chalk.yellow('    ⚠️  project.pbxproj not found - add bridge files manually to Xcode'));
            return;
        }

        if (this.dryRun) {
            console.log(chalk.yellow('    [DRY RUN] Would add bridge module to Xcode project'));
            return;
        }

        try {
            const project = xcode.project(pbxprojPath);

            // Parse project file
            await new Promise((resolve, reject) => {
                project.parse((err) => {
                    if (err) reject(err);
                    else resolve();
                });
            });

            // Check if bridge module is already in project
            const pbxFileRef = project.hash.project.objects['PBXFileReference'] || {};
            const alreadyAdded = Object.values(pbxFileRef).some(
                ref => typeof ref === 'object' && ref.path && ref.path.includes('RNXtremepushReact')
            );

            if (alreadyAdded) {
                console.log(chalk.gray('    ⏭  Bridge module already in Xcode project'));
                return;
            }

            // Get the main target name
            const mainTargetName = this.projectInfo.iosProjectName;
            const mainTarget = project.pbxTargetByName(mainTargetName);

            if (!mainTarget) {
                this.results.warnings.push(`Main target '${mainTargetName}' not found in Xcode project`);
                console.log(chalk.yellow(`    ⚠️  Main target not found - add bridge files manually to Xcode`));
                return;
            }

            // Create a group for the bridge module
            const bridgeFiles = files.filter(f => f.endsWith('.h') || f.endsWith('.m'));
            const groupName = 'react-native-xtremepush';
            const relativePath = 'react-native-xtremepush';

            // Add group to project
            const bridgeGroup = project.addPbxGroup(bridgeFiles, groupName, relativePath);

            // Find main group and add our bridge group
            const groups = project.hash.project.objects['PBXGroup'];
            for (const key in groups) {
                if (typeof groups[key] === 'object' &&
                    groups[key].name === undefined &&
                    groups[key].path === undefined) {
                    project.addToPbxGroup(bridgeGroup.uuid, key);
                    break;
                }
            }

            // Add .m file to Sources build phase of main target
            const mFile = files.find(f => f.endsWith('.m'));
            if (mFile) {
                const mFilePath = path.join(relativePath, mFile);
                project.addSourceFile(mFilePath, { target: mainTarget.uuid }, bridgeGroup.uuid);
            }

            // Write project file
            await fs.writeFile(pbxprojPath, project.writeSync(), 'utf8');

            if (!this.results.filesModified.includes(pbxprojPath)) {
                this.results.filesModified.push(pbxprojPath);
            }
            console.log(chalk.green('    ✓ Added bridge module to Xcode project'));

        } catch (error) {
            this.results.warnings.push(`Failed to add bridge module to Xcode project: ${error.message}. Manual setup may be required.`);
            console.log(chalk.yellow(`    ⚠️  Could not add bridge module to Xcode: ${error.message}`));
            console.log(chalk.gray('      You may need to manually add RNXtremepushReact.h and .m to Xcode.'));
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // STEP 6: Notification Service Extension
    // ═══════════════════════════════════════════════════════════════════════════

    async createServiceExtension() {
        const extensionDir = path.join(this.projectInfo.paths.ios, NSE_TARGET_NAME);
        const templateDir = path.join(__dirname, '..', '..', 'templates', 'ios');

        try {
            // Create directory
            if (!this.dryRun) {
                await fs.ensureDir(extensionDir);
            }

            // Copy NotificationService.swift
            const nseSourcePath = path.join(templateDir, 'NotificationService.swift');
            const nseTargetPath = path.join(extensionDir, 'NotificationService.swift');

            if (await fs.pathExists(nseSourcePath)) {
                const result = await this.injector.copyFile(nseSourcePath, nseTargetPath);
                if (result.success && !result.skipped) {
                    this.results.filesCreated.push(nseTargetPath);
                }
            }

            // Generate entitlements file
            const appGroupId = `group.${this.projectInfo.iosBundleId}.xtremepush`;
            const entitlementsContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>com.apple.security.application-groups</key>
    <array>
        <string>${appGroupId}</string>
    </array>
</dict>
</plist>`;

            const entitlementsPath = path.join(extensionDir, `${NSE_TARGET_NAME}.entitlements`);
            if (!this.dryRun) {
                await fs.writeFile(entitlementsPath, entitlementsContent, 'utf8');
            }
            this.results.filesCreated.push(entitlementsPath);

            // Generate Info.plist
            const bundleId = `${this.projectInfo.iosBundleId}.${NSE_TARGET_NAME}`;
            const appVersion = this.config.appVersion || '1.0';
            const buildNumber = this.config.buildNumber || '1';

            const infoPlistContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>$(DEVELOPMENT_LANGUAGE)</string>
    <key>CFBundleDisplayName</key>
    <string>${NSE_TARGET_NAME}</string>
    <key>CFBundleExecutable</key>
    <string>$(EXECUTABLE_NAME)</string>
    <key>CFBundleIdentifier</key>
    <string>${bundleId}</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>$(PRODUCT_NAME)</string>
    <key>CFBundlePackageType</key>
    <string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
    <key>CFBundleShortVersionString</key>
    <string>${appVersion}</string>
    <key>CFBundleVersion</key>
    <string>${buildNumber}</string>
    <key>NSExtension</key>
    <dict>
        <key>NSExtensionPointIdentifier</key>
        <string>com.apple.usernotifications.service</string>
        <key>NSExtensionPrincipalClass</key>
        <string>$(PRODUCT_MODULE_NAME).NotificationService</string>
    </dict>
    <key>MinimumOSVersion</key>
    <string>${IPHONEOS_DEPLOYMENT_TARGET}</string>
</dict>
</plist>`;

            const infoPlistPath = path.join(extensionDir, `${NSE_TARGET_NAME}-Info.plist`);
            if (!this.dryRun) {
                await fs.writeFile(infoPlistPath, infoPlistContent, 'utf8');
            }
            this.results.filesCreated.push(infoPlistPath);

            console.log(chalk.green('    ✓ Created Service Extension files'));

            // Modify Xcode project
            await this.modifyXcodeProject();

        } catch (error) {
            this.results.errors.push(`Service Extension: ${error.message}`);
            console.log(chalk.red(`    ✗ Error: ${error.message}`));
        }
    }

    async modifyXcodeProject() {
        const pbxprojPath = this.projectInfo.paths.iosPbxproj;

        if (!pbxprojPath || !await fs.pathExists(pbxprojPath)) {
            this.results.warnings.push('project.pbxproj not found - Service Extension may need manual Xcode setup');
            console.log(chalk.yellow('    ⚠️  project.pbxproj not found'));
            return;
        }

        if (this.dryRun) {
            console.log(chalk.yellow('    [DRY RUN] Would modify: project.pbxproj'));
            return;
        }

        try {
            const project = xcode.project(pbxprojPath);

            // Parse project file
            await new Promise((resolve, reject) => {
                project.parse((err) => {
                    if (err) reject(err);
                    else resolve();
                });
            });

            // Check if target already exists
            if (project.pbxTargetByName(NSE_TARGET_NAME)) {
                console.log(chalk.gray(`    ⏭  Service Extension target already exists in Xcode project`));
                return;
            }

            // Files to add to the group
            const sourceFiles = ['NotificationService.swift'];
            const extFiles = [`${NSE_TARGET_NAME}.entitlements`, `${NSE_TARGET_NAME}-Info.plist`];
            const allFiles = [...sourceFiles, ...extFiles];

            // Add group for extension files
            const extGroup = project.addPbxGroup(allFiles, NSE_TARGET_NAME, NSE_TARGET_NAME);

            // Find main group and add our extension group
            const groups = project.hash.project.objects['PBXGroup'];
            for (const key in groups) {
                if (typeof groups[key] === 'object' &&
                    groups[key].name === undefined &&
                    groups[key].path === undefined) {
                    project.addToPbxGroup(extGroup.uuid, key);
                    break;
                }
            }

            // Initialize required sections if missing
            const projObjects = project.hash.project.objects;
            projObjects['PBXTargetDependency'] = projObjects['PBXTargetDependency'] || {};
            projObjects['PBXContainerItemProxy'] = projObjects['PBXContainerItemProxy'] || {};

            // Add target
            const bundleId = `${this.projectInfo.iosBundleId}.${NSE_TARGET_NAME}`;
            const nseTarget = project.addTarget(
                NSE_TARGET_NAME,
                'app_extension',
                NSE_TARGET_NAME,
                bundleId
            );

            // Add build phases
            project.addBuildPhase(
                sourceFiles,
                'PBXSourcesBuildPhase',
                'Sources',
                nseTarget.uuid
            );
            project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', nseTarget.uuid);
            project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', nseTarget.uuid);

            // Configure build settings
            const configurations = project.pbxXCBuildConfigurationSection();
            for (const key in configurations) {
                if (typeof configurations[key].buildSettings !== 'undefined' &&
                    configurations[key].buildSettings.PRODUCT_NAME === `"${NSE_TARGET_NAME}"`) {

                    const settings = configurations[key].buildSettings;
                    settings.DEVELOPMENT_TEAM = this.config.devTeam || '';
                    settings.IPHONEOS_DEPLOYMENT_TARGET = IPHONEOS_DEPLOYMENT_TARGET;
                    settings.TARGETED_DEVICE_FAMILY = TARGETED_DEVICE_FAMILY;
                    settings.CODE_SIGN_ENTITLEMENTS = `${NSE_TARGET_NAME}/${NSE_TARGET_NAME}.entitlements`;
                    settings.CODE_SIGN_STYLE = 'Automatic';
                    settings.SWIFT_VERSION = SWIFT_VERSION;
                    settings.PRODUCT_NAME = `"$(TARGET_NAME)"`;
                    settings.PRODUCT_BUNDLE_IDENTIFIER = bundleId;
                }
            }

            // Add target attributes
            if (this.config.devTeam) {
                project.addTargetAttribute('DevelopmentTeam', this.config.devTeam, nseTarget);
                project.addTargetAttribute('DevelopmentTeam', this.config.devTeam);
            }

            // Write project file
            await fs.writeFile(pbxprojPath, project.writeSync(), 'utf8');

            this.results.filesModified.push(pbxprojPath);
            console.log(chalk.green('    ✓ Added Service Extension target to Xcode project'));

        } catch (error) {
            this.results.warnings.push(`Failed to modify Xcode project: ${error.message}. Manual setup may be required.`);
            console.log(chalk.yellow(`    ⚠️  Could not modify Xcode project: ${error.message}`));
            console.log(chalk.gray('      You may need to manually add the Service Extension target in Xcode.'));
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // STEP 7: SSL Certificate Copy
    // ═══════════════════════════════════════════════════════════════════════════

    async copyCertificate() {
        const sourcePath = path.isAbsolute(this.config.certificatePath)
            ? this.config.certificatePath
            : path.join(this.projectInfo.projectRoot, this.config.certificatePath);

        const certFileName = path.basename(this.config.certificatePath);
        const targetPath = path.join(
            this.projectInfo.paths.ios,
            this.projectInfo.iosProjectName,
            certFileName
        );

        try {
            if (!await fs.pathExists(sourcePath)) {
                this.results.warnings.push(`Certificate file not found: ${this.config.certificatePath}`);
                console.log(chalk.yellow(`    ⚠️  Certificate not found: ${this.config.certificatePath}`));
                return;
            }

            const result = await this.injector.copyFile(sourcePath, targetPath);

            if (result.success && !result.skipped) {
                this.results.filesCreated.push(targetPath);
                console.log(chalk.green(`    ✓ Copied certificate: ${certFileName}`));
            } else if (result.skipped) {
                this.results.skipped.push(targetPath);
                console.log(chalk.gray(`    ⏭  Certificate already exists: ${certFileName}`));
            }

        } catch (error) {
            this.results.errors.push(`Certificate: ${error.message}`);
            console.log(chalk.red(`    ✗ Error: ${error.message}`));
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // Warnings & Helpers
    // ═══════════════════════════════════════════════════════════════════════════

    async checkWarnings() {
        // Service Extension capability reminder
        if (this.config.enableRichMedia) {
            this.results.warnings.push(
                'After running the CLI, you may need to manually enable the "Push Notifications" capability for the XtremePushNotificationServiceExtension target in Xcode.'
            );
        }

        // pod install reminder
        this.results.warnings.push(
            'Remember to run "cd ios && pod install" to install the dependencies.'
        );
    }

    recordResult(result) {
        if (result.success && !result.skipped) {
            if (!this.results.filesModified.includes(result.filePath)) {
                this.results.filesModified.push(result.filePath);
            }
        } else if (result.skipped) {
            if (!this.results.skipped.includes(result.filePath)) {
                this.results.skipped.push(result.filePath);
            }
        } else {
            this.results.errors.push(`${result.filePath}: ${result.reason}`);
        }
    }
}

module.exports = IOSIntegrator;
