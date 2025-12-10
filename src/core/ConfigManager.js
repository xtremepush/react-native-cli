/**
 * ConfigManager
 *
 * Handles loading, validating, and merging configuration from:
 * 1. User's xtremepush.config.js
 * 2. Integration Matrix defaults (src/data/integration_matrix.json)
 * 3. package.json xtremepush section (fallback)
 */

const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');

// Load the integration matrix for defaults and schema
const integrationMatrix = require('../data/integration_matrix.json');

/**
 * Default configuration values
 */
const DEFAULT_CONFIG = {
    applicationKey: '',
    iosAppKey: '',
    androidAppKey: '',
    googleSenderId: '',
    enableDebugLogs: false,
    enableLocationServices: false,
    enableGeo: false,
    enableBeacons: false,
    enableRichMedia: false,
    serverUrl: '',
    useUsServer: false,
    usServerUrl: 'https://sdk.us.xtremepush.com',
    enablePinning: false,
    certificatePath: '',
    devTeam: '',
    apsEnvironment: 'development'
};

class ConfigManager {
    constructor() {
        this.config = null;
        this.projectRoot = process.cwd();
    }

    /**
     * Load configuration from various sources
     * Priority: xtremepush.config.js > package.json > defaults
     *
     * @param {string} configPath - Path to config file (relative or absolute)
     * @returns {Object} Merged configuration object
     */
    async load(configPath = 'xtremepush.config.js') {
        let userConfig = {};

        // Try loading from xtremepush.config.js
        const fullConfigPath = path.isAbsolute(configPath)
            ? configPath
            : path.join(this.projectRoot, configPath);

        if (await fs.pathExists(fullConfigPath)) {
            try {
                // Clear require cache to ensure fresh load
                delete require.cache[require.resolve(fullConfigPath)];
                userConfig = require(fullConfigPath);
                console.log(chalk.gray(`  Loaded config from: ${configPath}`));
            } catch (error) {
                throw new Error(`Failed to parse ${configPath}: ${error.message}`);
            }
        } else {
            // Try loading from package.json
            const packageJsonPath = path.join(this.projectRoot, 'package.json');
            if (await fs.pathExists(packageJsonPath)) {
                try {
                    const packageJson = await fs.readJson(packageJsonPath);
                    if (packageJson.xtremepush) {
                        userConfig = packageJson.xtremepush;
                        console.log(chalk.gray('  Loaded config from: package.json'));
                    }
                } catch (error) {
                    // Ignore package.json errors
                }
            }
        }

        // Merge with defaults
        this.config = this.mergeConfig(userConfig);

        // Validate required fields
        this.validate();

        // Process derived values
        this.processDerivedValues();

        return this.config;
    }

    /**
     * Merge user config with defaults
     *
     * @param {Object} userConfig - User-provided configuration
     * @returns {Object} Merged configuration
     */
    mergeConfig(userConfig) {
        const merged = { ...DEFAULT_CONFIG };

        // Merge user values (only defined values)
        Object.keys(userConfig).forEach(key => {
            if (userConfig[key] !== undefined && userConfig[key] !== null) {
                merged[key] = userConfig[key];
            }
        });

        return merged;
    }

    /**
     * Validate configuration
     * @throws {Error} If required fields are missing
     */
    validate() {
        const errors = [];
        const warnings = [];

        // Required field
        if (!this.config.applicationKey) {
            errors.push('applicationKey is required');
        }

        // Conditional requirements
        if (this.config.enableRichMedia && !this.config.devTeam) {
            warnings.push('devTeam is recommended when enableRichMedia is true');
        }

        if (this.config.enablePinning && !this.config.certificatePath) {
            errors.push('certificatePath is required when enablePinning is true');
        }

        // Android-specific
        if (!this.config.googleSenderId) {
            warnings.push('googleSenderId not set - push notifications may not work on Android');
        }

        // Print warnings
        if (warnings.length > 0) {
            console.log(chalk.yellow('\n  Configuration warnings:'));
            warnings.forEach(w => console.log(chalk.yellow(`    ⚠️  ${w}`)));
        }

        // Throw on errors (only if applicationKey is expected)
        if (errors.length > 0 && this.config.applicationKey === '') {
            // Don't throw - just return, let caller handle missing config
            return;
        }

        if (errors.length > 0) {
            throw new Error(`Configuration errors:\n  ${errors.join('\n  ')}`);
        }
    }

    /**
     * Process derived configuration values
     */
    processDerivedValues() {
        // iOS app key defaults to main applicationKey
        if (!this.config.iosAppKey) {
            this.config.iosAppKey = this.config.applicationKey;
        }

        // Android app key defaults to main applicationKey
        if (!this.config.androidAppKey) {
            this.config.androidAppKey = this.config.applicationKey;
        }

        // Server URL for US region
        if (this.config.useUsServer && !this.config.serverUrl) {
            this.config.serverUrl = this.config.usServerUrl;
        }

        // Parse certificate path for filename and extension
        if (this.config.certificatePath) {
            const certParts = path.basename(this.config.certificatePath).split('.');
            this.config.certificateFileExt = certParts.pop() || 'cer';
            this.config.certificateFileName = certParts.join('.');
        }

        // Store reference to integration matrix
        this.config._integrationMatrix = integrationMatrix;
    }

    /**
     * Get a specific configuration value
     *
     * @param {string} key - Configuration key
     * @param {*} defaultValue - Default value if key not found
     * @returns {*} Configuration value
     */
    get(key, defaultValue = null) {
        if (!this.config) {
            throw new Error('Configuration not loaded. Call load() first.');
        }
        return this.config[key] !== undefined ? this.config[key] : defaultValue;
    }

    /**
     * Get the full configuration object
     * @returns {Object} Full configuration
     */
    getAll() {
        if (!this.config) {
            throw new Error('Configuration not loaded. Call load() first.');
        }
        return { ...this.config };
    }

    /**
     * Get the integration matrix
     * @returns {Object} Integration matrix
     */
    getIntegrationMatrix() {
        return integrationMatrix;
    }

    /**
     * Render a template string with configuration values
     * Supports Mustache-style placeholders: {{key}}, {{#key}}...{{/key}}
     *
     * @param {string} template - Template string
     * @param {Object} extraContext - Additional context values
     * @returns {string} Rendered string
     */
    renderTemplate(template, extraContext = {}) {
        const context = { ...this.config, ...extraContext };
        let result = template;

        // Handle conditional blocks: {{#key}}...{{/key}}
        result = result.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (match, key, content) => {
            return context[key] ? content : '';
        });

        // Handle inverted conditional blocks: {{^key}}...{{/key}}
        result = result.replace(/\{\{\^(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (match, key, content) => {
            return !context[key] ? content : '';
        });

        // Handle simple placeholders: {{key}}
        result = result.replace(/\{\{(\w+)\}\}/g, (match, key) => {
            return context[key] !== undefined ? context[key] : match;
        });

        return result;
    }

    /**
     * Generate a sample configuration file
     *
     * @param {string} outputPath - Path to write the config file
     */
    async generateSampleConfig(outputPath) {
        const sampleConfig = `/**
 * Xtremepush Configuration
 *
 * This file configures the Xtremepush SDK integration for your React Native app.
 * Documentation: https://docs.xtremepush.com/docs/react-native
 */

module.exports = {
    // ═══════════════════════════════════════════════════════════════
    // REQUIRED SETTINGS
    // ═══════════════════════════════════════════════════════════════

    /**
     * Your Xtremepush Application Key
     * Find this in Xtremepush Dashboard > Settings > Apps & Sites
     */
    applicationKey: 'YOUR_XTREMEPUSH_APP_KEY',

    /**
     * Firebase Cloud Messaging Sender ID
     * Find this in Firebase Console > Project Settings > Cloud Messaging
     */
    googleSenderId: 'YOUR_FCM_SENDER_ID',

    // ═══════════════════════════════════════════════════════════════
    // OPTIONAL: Platform-Specific Keys
    // ═══════════════════════════════════════════════════════════════

    /**
     * iOS-specific app key (if different from applicationKey)
     */
    // iosAppKey: 'YOUR_IOS_APP_KEY',

    /**
     * Android-specific app key (if different from applicationKey)
     */
    // androidAppKey: 'YOUR_ANDROID_APP_KEY',

    // ═══════════════════════════════════════════════════════════════
    // OPTIONAL: Feature Toggles
    // ═══════════════════════════════════════════════════════════════

    /**
     * Enable SDK debug logging (default: false)
     * Set to true during development
     */
    enableDebugLogs: false,

    /**
     * Enable location services for geo-fencing (default: true)
     * This adds location permissions to AndroidManifest.xml
     */
    enableLocationServices: true,

    /**
     * Enable geofence functionality (default: false)
     */
    enableGeo: false,

    /**
     * Enable iBeacon functionality (default: false)
     */
    enableBeacons: false,

    /**
     * Enable iOS Rich Media notifications (default: false)
     * This creates a Notification Service Extension in your iOS project
     */
    enableRichMedia: false,

    // ═══════════════════════════════════════════════════════════════
    // OPTIONAL: Server Configuration
    // ═══════════════════════════════════════════════════════════════

    /**
     * Custom server URL (leave empty for default EU server)
     */
    // serverUrl: '',

    /**
     * Use US server (default: false)
     * If true, uses https://sdk.us.xtremepush.com
     */
    useUsServer: false,

    /**
     * Enable SSL certificate pinning (default: false)
     */
    enablePinning: false,

    /**
     * Path to SSL certificate file (required if enablePinning is true)
     */
    // certificatePath: './certs/xtremepush.cer',

    // ═══════════════════════════════════════════════════════════════
    // OPTIONAL: iOS-Specific Settings
    // ═══════════════════════════════════════════════════════════════

    /**
     * Apple Development Team ID
     * Required for Notification Service Extension
     * Find this in Xcode > Signing & Capabilities
     */
    // devTeam: 'YOUR_TEAM_ID',

    /**
     * APS Environment: 'development' or 'production'
     * Default: 'development'
     */
    apsEnvironment: 'development',
};
`;

        const fullPath = path.isAbsolute(outputPath)
            ? outputPath
            : path.join(this.projectRoot, outputPath);

        await fs.writeFile(fullPath, sampleConfig, 'utf8');
    }

    /**
     * Check if a condition from the integration matrix is satisfied
     *
     * @param {string} condition - Condition string (e.g., "config.enableRichMedia === true")
     * @returns {boolean} Whether condition is satisfied
     */
    evaluateCondition(condition) {
        if (!condition) return true;

        // Create a safe evaluation context
        const config = this.config;

        try {
            // Simple condition parser (not using eval for security)
            // Supports: config.key === value, config.key !== value, config.key
            const match = condition.match(/config\.(\w+)\s*(===|!==|==|!=)?\s*(.+)?/);

            if (!match) return true;

            const [, key, operator, value] = match;
            const configValue = config[key];

            if (!operator) {
                // Just checking truthiness
                return !!configValue;
            }

            // Parse the comparison value
            let compareValue;
            if (value === 'true') compareValue = true;
            else if (value === 'false') compareValue = false;
            else if (value === 'null') compareValue = null;
            else if (value === 'undefined') compareValue = undefined;
            else if (/^['"].*['"]$/.test(value)) compareValue = value.slice(1, -1);
            else if (!isNaN(value)) compareValue = Number(value);
            else compareValue = value;

            switch (operator) {
                case '===':
                case '==':
                    return configValue === compareValue;
                case '!==':
                case '!=':
                    return configValue !== compareValue;
                default:
                    return true;
            }
        } catch (error) {
            console.warn(chalk.yellow(`Warning: Failed to evaluate condition "${condition}"`));
            return true;
        }
    }
}

module.exports = ConfigManager;
