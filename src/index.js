#!/usr/bin/env node

/**
 * Xtremepush React Native CLI
 *
 * CLI tool to integrate Xtremepush SDK into bare React Native projects.
 *
 * Usage:
 *   npx xtremepush-setup init          - Initialize Xtremepush integration
 *   npx xtremepush-setup verify        - Verify current integration status
 *   npx xtremepush-setup android       - Run Android integration only
 *   npx xtremepush-setup ios           - Run iOS integration only
 */

const { program } = require('commander');
const chalk = require('chalk');
const inquirer = require('inquirer');
const path = require('path');

const ConfigManager = require('./core/ConfigManager');
const ProjectDetector = require('./core/ProjectDetector');
const AndroidIntegrator = require('./android/AndroidIntegrator');
const IOSIntegrator = require('./ios/IOSIntegrator');

const packageJson = require('../package.json');

// ASCII Banner
const BANNER = `
┌──────────────────────────────────────────────┐
│ Xtremepush React Native CLI Setup                │
└──────────────────────────────────────────────┘
`;

/**
 * Main CLI Application
 */
class XtremepushCLI {
    constructor() {
        this.configManager = new ConfigManager();
        this.projectDetector = new ProjectDetector();
    }

    /**
     * Initialize the CLI program
     */
    init() {
        program
            .name('xtremepush-setup')
            .description('CLI tool to integrate Xtremepush SDK into bare React Native projects')
            .version(packageJson.version);

        // Init command - Full integration
        program
            .command('init')
            .description('Initialize Xtremepush integration for both Android and iOS')
            .option('-c, --config <path>', 'Path to config file', 'xtremepush.config.js')
            .option('--skip-android', 'Skip Android integration')
            .option('--skip-ios', 'Skip iOS integration')
            .option('--dry-run', 'Preview changes without writing files')
            .option('-y, --yes', 'Skip confirmation prompts')
            .action((options) => this.handleInit(options));

        // Verify command - Check integration status
        program
            .command('verify')
            .description('Verify current Xtremepush integration status')
            .option('-v, --verbose', 'Show detailed verification results')
            .action((options) => this.handleVerify(options));

        // Android-only command
        program
            .command('android')
            .description('Run Android integration only')
            .option('-c, --config <path>', 'Path to config file', 'xtremepush.config.js')
            .option('--dry-run', 'Preview changes without writing files')
            .action((options) => this.handleAndroid(options));

        // iOS-only command
        program
            .command('ios')
            .description('Run iOS integration only')
            .option('-c, --config <path>', 'Path to config file', 'xtremepush.config.js')
            .option('--dry-run', 'Preview changes without writing files')
            .action((options) => this.handleIOS(options));

        // Generate config command
        program
            .command('generate-config')
            .description('Generate a sample xtremepush.config.js file')
            .option('-o, --output <path>', 'Output path', 'xtremepush.config.js')
            .action((options) => this.handleGenerateConfig(options));

        program.parse();
    }

    /**
     * Print the banner
     */
    printBanner() {
        console.log(chalk.cyan(BANNER));
    }

    /**
     * Handle 'init' command - Full integration
     */
    async handleInit(options) {
        this.printBanner();
        console.log(chalk.blue.bold('\n📦 Initializing Xtremepush Integration...\n'));

        try {
            // Step 1: Detect project
            const projectInfo = await this.detectProject();
            if (!projectInfo.isValid) {
                this.exitWithError('Not a valid React Native project. Please run this command from your project root.');
            }

            // Step 2: Load configuration
            const config = await this.loadConfig(options.config);
            if (!config) {
                return;
            }

            // Step 3: Show summary and confirm
            if (!options.yes) {
                const confirmed = await this.confirmIntegration(config, projectInfo, options);
                if (!confirmed) {
                    console.log(chalk.yellow('\n⚠️  Integration cancelled by user.\n'));
                    return;
                }
            }

            // Step 4: Run integrations
            const results = { android: null, ios: null };

            if (!options.skipAndroid && projectInfo.hasAndroid) {
                console.log(chalk.blue('\n📱 Running Android Integration...\n'));
                const androidIntegrator = new AndroidIntegrator(config, projectInfo, options.dryRun);
                results.android = await androidIntegrator.integrate();
            }

            if (!options.skipIos && projectInfo.hasIOS) {
                console.log(chalk.blue('\n🍎 Running iOS Integration...\n'));
                const iosIntegrator = new IOSIntegrator(config, projectInfo, options.dryRun);
                results.ios = await iosIntegrator.integrate();
            }

            // Step 5: Print summary
            this.printSummary(results, options.dryRun);

        } catch (error) {
            this.exitWithError(`Integration failed: ${error.message}`);
        }
    }

    /**
     * Handle 'verify' command
     */
    async handleVerify(options) {
        this.printBanner();
        console.log(chalk.blue.bold('\n🔍 Verifying Xtremepush Integration...\n'));

        try {
            const projectInfo = await this.detectProject();
            if (!projectInfo.isValid) {
                this.exitWithError('Not a valid React Native project.');
            }

            const verificationResults = {
                android: { status: 'unknown', checks: [] },
                ios: { status: 'unknown', checks: [] }
            };

            if (projectInfo.hasAndroid) {
                const androidIntegrator = new AndroidIntegrator({}, projectInfo, true);
                verificationResults.android = await androidIntegrator.verify();
            }

            if (projectInfo.hasIOS) {
                const iosIntegrator = new IOSIntegrator({}, projectInfo, true);
                verificationResults.ios = await iosIntegrator.verify();
            }

            this.printVerificationResults(verificationResults, options.verbose);

        } catch (error) {
            this.exitWithError(`Verification failed: ${error.message}`);
        }
    }

    /**
     * Handle 'android' command
     */
    async handleAndroid(options) {
        this.printBanner();
        console.log(chalk.blue.bold('\n📱 Running Android Integration...\n'));

        try {
            const projectInfo = await this.detectProject();
            if (!projectInfo.hasAndroid) {
                this.exitWithError('No Android project found in ./android directory.');
            }

            const config = await this.loadConfig(options.config);
            if (!config) return;

            const androidIntegrator = new AndroidIntegrator(config, projectInfo, options.dryRun);
            const results = await androidIntegrator.integrate();

            this.printSummary({ android: results, ios: null }, options.dryRun);

        } catch (error) {
            this.exitWithError(`Android integration failed: ${error.message}`);
        }
    }

    /**
     * Handle 'ios' command
     */
    async handleIOS(options) {
        this.printBanner();
        console.log(chalk.blue.bold('\n🍎 Running iOS Integration...\n'));

        try {
            const projectInfo = await this.detectProject();
            if (!projectInfo.hasIOS) {
                this.exitWithError('No iOS project found in ./ios directory.');
            }

            const config = await this.loadConfig(options.config);
            if (!config) return;

            const iosIntegrator = new IOSIntegrator(config, projectInfo, options.dryRun);
            const results = await iosIntegrator.integrate();

            this.printSummary({ android: null, ios: results }, options.dryRun);

        } catch (error) {
            this.exitWithError(`iOS integration failed: ${error.message}`);
        }
    }

    /**
     * Handle 'generate-config' command
     */
    async handleGenerateConfig(options) {
        this.printBanner();
        console.log(chalk.blue.bold('\n📝 Generating Configuration File...\n'));

        try {
            await this.configManager.generateSampleConfig(options.output);
            console.log(chalk.green(`✅ Configuration file generated: ${options.output}`));
            console.log(chalk.gray('\nPlease edit this file with your Xtremepush credentials.\n'));
        } catch (error) {
            this.exitWithError(`Failed to generate config: ${error.message}`);
        }
    }

    /**
     * Detect project information
     */
    async detectProject() {
        console.log(chalk.gray('Detecting project structure...'));
        const projectInfo = await this.projectDetector.detect(process.cwd());

        if (projectInfo.isValid) {
            console.log(chalk.green(`✅ Detected: ${projectInfo.name}`));
            console.log(chalk.gray(`   Android: ${projectInfo.hasAndroid ? '✓' : '✗'}`));
            console.log(chalk.gray(`   iOS: ${projectInfo.hasIOS ? '✓' : '✗'}`));
            if (projectInfo.androidPackage) {
                console.log(chalk.gray(`   Android Package: ${projectInfo.androidPackage}`));
            }
            if (projectInfo.iosBundleId) {
                console.log(chalk.gray(`   iOS Bundle ID: ${projectInfo.iosBundleId}`));
            }
        }

        return projectInfo;
    }

    /**
     * Load configuration
     */
    async loadConfig(configPath) {
        console.log(chalk.gray(`\nLoading configuration from ${configPath}...`));

        try {
            const config = await this.configManager.load(configPath);

            if (!config.applicationKey) {
                console.log(chalk.yellow('\n⚠️  No configuration file found or missing applicationKey.'));

                const { shouldGenerate } = await inquirer.prompt([{
                    type: 'confirm',
                    name: 'shouldGenerate',
                    message: 'Would you like to generate a sample config file?',
                    default: true
                }]);

                if (shouldGenerate) {
                    await this.handleGenerateConfig({ output: configPath });
                    console.log(chalk.yellow('\nPlease edit the config file and run this command again.\n'));
                }
                return null;
            }

            console.log(chalk.green('✅ Configuration loaded successfully'));
            return config;

        } catch (error) {
            this.exitWithError(`Failed to load configuration: ${error.message}`);
        }
    }

    /**
     * Confirm integration with user
     */
    async confirmIntegration(config, projectInfo, options) {
        console.log(chalk.blue('\n📋 Integration Summary:\n'));

        console.log(chalk.white('  Configuration:'));
        console.log(chalk.gray(`    Application Key: ${config.applicationKey.substring(0, 8)}...`));
        console.log(chalk.gray(`    Debug Logs: ${config.enableDebugLogs ? 'Enabled' : 'Disabled'}`));
        console.log(chalk.gray(`    Location Services: ${config.enableLocationServices ? 'Enabled' : 'Disabled'}`));
        console.log(chalk.gray(`    Rich Media (iOS): ${config.enableRichMedia ? 'Enabled' : 'Disabled'}`));

        if (config.serverUrl) {
            console.log(chalk.gray(`    Server URL: ${config.serverUrl}`));
        }

        console.log(chalk.white('\n  Platforms:'));
        if (!options.skipAndroid && projectInfo.hasAndroid) {
            console.log(chalk.gray('    ✓ Android'));
        }
        if (!options.skipIos && projectInfo.hasIOS) {
            console.log(chalk.gray('    ✓ iOS'));
        }

        if (options.dryRun) {
            console.log(chalk.yellow('\n  [DRY RUN MODE - No files will be modified]\n'));
        }

        const { confirmed } = await inquirer.prompt([{
            type: 'confirm',
            name: 'confirmed',
            message: 'Proceed with integration?',
            default: true
        }]);

        return confirmed;
    }

    /**
     * Print integration summary
     */
    printSummary(results, isDryRun) {
        console.log(chalk.blue.bold('\n════════════════════════════════════════'));
        console.log(chalk.blue.bold('           Integration Summary           '));
        console.log(chalk.blue.bold('════════════════════════════════════════\n'));

        if (isDryRun) {
            console.log(chalk.yellow('🔍 DRY RUN - No files were modified\n'));
        }

        if (results.android) {
            console.log(chalk.white('📱 Android:'));
            this.printResultDetails(results.android);
        }

        if (results.ios) {
            console.log(chalk.white('\n🍎 iOS:'));
            this.printResultDetails(results.ios);
        }

        // Print warnings
        const allWarnings = [
            ...(results.android?.warnings || []),
            ...(results.ios?.warnings || [])
        ];

        if (allWarnings.length > 0) {
            console.log(chalk.yellow('\n⚠️  Warnings:'));
            allWarnings.forEach(warning => {
                console.log(chalk.yellow(`   • ${warning}`));
            });
        }

        // Print next steps
        console.log(chalk.blue.bold('\n📝 Next Steps:\n'));
        if (results.android) {
            console.log(chalk.gray('   1. Ensure google-services.json is in android/app/'));
            console.log(chalk.gray('   2. Run: cd android && ./gradlew clean'));
        }
        if (results.ios) {
            console.log(chalk.gray('   3. Run: cd ios && pod install'));
            console.log(chalk.gray('   4. Open Xcode and verify Push Notifications capability'));
        }
        console.log(chalk.gray('   5. Build and test your app\n'));
    }

    /**
     * Print result details
     */
    printResultDetails(result) {
        if (result.success) {
            console.log(chalk.green('   Status: Success'));
        } else {
            console.log(chalk.red('   Status: Failed'));
        }

        if (result.filesModified?.length > 0) {
            console.log(chalk.gray(`   Files modified: ${result.filesModified.length}`));
            result.filesModified.forEach(file => {
                console.log(chalk.gray(`     • ${file}`));
            });
        }

        if (result.filesCreated?.length > 0) {
            console.log(chalk.gray(`   Files created: ${result.filesCreated.length}`));
            result.filesCreated.forEach(file => {
                console.log(chalk.gray(`     • ${file}`));
            });
        }

        if (result.skipped?.length > 0) {
            console.log(chalk.gray(`   Skipped (already exists): ${result.skipped.length}`));
        }
    }

    /**
     * Print verification results
     */
    printVerificationResults(results, verbose) {
        console.log(chalk.blue.bold('\n════════════════════════════════════════'));
        console.log(chalk.blue.bold('         Verification Results            '));
        console.log(chalk.blue.bold('════════════════════════════════════════\n'));

        ['android', 'ios'].forEach(platform => {
            const result = results[platform];
            const icon = platform === 'android' ? '📱' : '🍎';
            const name = platform.charAt(0).toUpperCase() + platform.slice(1);

            console.log(chalk.white(`${icon} ${name}:`));

            if (result.status === 'complete') {
                console.log(chalk.green('   Status: ✅ Fully Integrated'));
            } else if (result.status === 'partial') {
                console.log(chalk.yellow('   Status: ⚠️  Partially Integrated'));
            } else if (result.status === 'not_integrated') {
                console.log(chalk.red('   Status: ❌ Not Integrated'));
            } else {
                console.log(chalk.gray('   Status: Unknown'));
            }

            if (verbose && result.checks?.length > 0) {
                console.log(chalk.gray('   Checks:'));
                result.checks.forEach(check => {
                    const icon = check.passed ? chalk.green('✓') : chalk.red('✗');
                    console.log(chalk.gray(`     ${icon} ${check.name}`));
                });
            }

            console.log('');
        });
    }

    /**
     * Exit with error
     */
    exitWithError(message) {
        console.log(chalk.red(`\n❌ Error: ${message}\n`));
        process.exit(1);
    }
}

// Run CLI
const cli = new XtremepushCLI();
cli.init();
