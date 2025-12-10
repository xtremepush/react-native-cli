/**
 * Content Injector - The Idempotency Engine
 *
 * Provides robust, idempotent file modification utilities.
 * All injection functions check if content already exists before writing,
 * preventing duplicate code when the CLI is run multiple times.
 */

const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');

/**
 * Result object returned by injection functions
 */
class InjectionResult {
    constructor() {
        this.success = false;
        this.skipped = false;
        this.reason = '';
        this.filePath = '';
        this.action = '';
    }

    static success(filePath, action) {
        const result = new InjectionResult();
        result.success = true;
        result.filePath = filePath;
        result.action = action;
        return result;
    }

    static skipped(filePath, reason) {
        const result = new InjectionResult();
        result.success = true;
        result.skipped = true;
        result.reason = reason;
        result.filePath = filePath;
        return result;
    }

    static failed(filePath, reason) {
        const result = new InjectionResult();
        result.success = false;
        result.reason = reason;
        result.filePath = filePath;
        return result;
    }
}

/**
 * Content Injector Class
 */
class ContentInjector {
    constructor(options = {}) {
        this.dryRun = options.dryRun || false;
        this.verbose = options.verbose || false;
        this.backupEnabled = options.backup !== false;
        this.results = [];
    }

    /**
     * Log a message (respects verbose setting)
     */
    log(message, always = false) {
        if (this.verbose || always) {
            console.log(message);
        }
    }

    /**
     * Check if content already exists in file (idempotency check)
     *
     * @param {string} content - File content
     * @param {string} marker - String to check for
     * @returns {boolean} True if marker exists
     */
    contentExists(content, marker) {
        if (!marker) return false;
        return content.includes(marker);
    }

    /**
     * Create a backup of the file before modification
     *
     * @param {string} filePath - Path to file
     */
    async backup(filePath) {
        if (!this.backupEnabled) return;

        const backupPath = `${filePath}.backup`;
        if (await fs.pathExists(filePath)) {
            await fs.copy(filePath, backupPath);
            this.log(chalk.gray(`  Backup created: ${backupPath}`));
        }
    }

    /**
     * Write content to file (respects dry-run mode)
     *
     * @param {string} filePath - Path to file
     * @param {string} content - Content to write
     */
    async writeFile(filePath, content) {
        if (this.dryRun) {
            this.log(chalk.yellow(`  [DRY RUN] Would write to: ${filePath}`));
            return;
        }

        // Ensure directory exists
        await fs.ensureDir(path.dirname(filePath));
        await fs.writeFile(filePath, content, 'utf8');
    }

    /**
     * Inject content after a specific anchor pattern
     *
     * @param {string} filePath - Path to file
     * @param {Object} options - Injection options
     * @param {string|RegExp} options.anchor - Pattern to find insertion point
     * @param {string} options.content - Content to inject
     * @param {string} options.idempotencyCheck - String to check for existing injection
     * @param {string} options.position - 'after' (default) or 'before'
     * @returns {InjectionResult}
     */
    async injectContent(filePath, options) {
        const {
            anchor,
            content,
            idempotencyCheck,
            position = 'after'
        } = options;

        try {
            // Check file exists
            if (!await fs.pathExists(filePath)) {
                return InjectionResult.failed(filePath, 'File not found');
            }

            // Read file
            let fileContent = await fs.readFile(filePath, 'utf8');

            // Idempotency check
            if (idempotencyCheck && this.contentExists(fileContent, idempotencyCheck)) {
                this.log(chalk.gray(`  ⏭  Skipped (already exists): ${path.basename(filePath)}`));
                return InjectionResult.skipped(filePath, 'Content already exists');
            }

            // Find anchor
            const regex = anchor instanceof RegExp ? anchor : new RegExp(anchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
            const match = fileContent.match(regex);

            if (!match) {
                return InjectionResult.failed(filePath, `Anchor not found: ${anchor}`);
            }

            // Inject content
            const insertIndex = position === 'before'
                ? match.index
                : match.index + match[0].length;

            const newContent = fileContent.slice(0, insertIndex) +
                content +
                fileContent.slice(insertIndex);

            // Backup and write
            await this.backup(filePath);
            await this.writeFile(filePath, newContent);

            this.log(chalk.green(`  ✓ Modified: ${path.basename(filePath)}`), true);
            return InjectionResult.success(filePath, 'injected');

        } catch (error) {
            return InjectionResult.failed(filePath, error.message);
        }
    }

    /**
     * Inject content using a regex pattern with capture groups
     *
     * @param {string} filePath - Path to file
     * @param {Object} options - Injection options
     * @param {RegExp} options.pattern - Regex pattern with capture groups
     * @param {string} options.replacement - Replacement string (can use $1, $2, etc.)
     * @param {string} options.idempotencyCheck - String to check for existing injection
     * @returns {InjectionResult}
     */
    async injectWithPattern(filePath, options) {
        const { pattern, replacement, idempotencyCheck } = options;

        try {
            if (!await fs.pathExists(filePath)) {
                return InjectionResult.failed(filePath, 'File not found');
            }

            let fileContent = await fs.readFile(filePath, 'utf8');

            // Idempotency check
            if (idempotencyCheck && this.contentExists(fileContent, idempotencyCheck)) {
                this.log(chalk.gray(`  ⏭  Skipped (already exists): ${path.basename(filePath)}`));
                return InjectionResult.skipped(filePath, 'Content already exists');
            }

            // Check if pattern matches
            if (!pattern.test(fileContent)) {
                return InjectionResult.failed(filePath, 'Pattern not found');
            }

            // Replace
            const newContent = fileContent.replace(pattern, replacement);

            if (newContent === fileContent) {
                return InjectionResult.skipped(filePath, 'No changes made');
            }

            await this.backup(filePath);
            await this.writeFile(filePath, newContent);

            this.log(chalk.green(`  ✓ Modified: ${path.basename(filePath)}`), true);
            return InjectionResult.success(filePath, 'pattern-injected');

        } catch (error) {
            return InjectionResult.failed(filePath, error.message);
        }
    }

    /**
     * Append content to end of file
     *
     * @param {string} filePath - Path to file
     * @param {Object} options - Append options
     * @param {string} options.content - Content to append
     * @param {string} options.idempotencyCheck - String to check for existing content
     * @returns {InjectionResult}
     */
    async appendContent(filePath, options) {
        const { content, idempotencyCheck } = options;

        try {
            if (!await fs.pathExists(filePath)) {
                return InjectionResult.failed(filePath, 'File not found');
            }

            let fileContent = await fs.readFile(filePath, 'utf8');

            // Idempotency check
            if (idempotencyCheck && this.contentExists(fileContent, idempotencyCheck)) {
                this.log(chalk.gray(`  ⏭  Skipped (already exists): ${path.basename(filePath)}`));
                return InjectionResult.skipped(filePath, 'Content already exists');
            }

            const newContent = fileContent + content;

            await this.backup(filePath);
            await this.writeFile(filePath, newContent);

            this.log(chalk.green(`  ✓ Appended to: ${path.basename(filePath)}`), true);
            return InjectionResult.success(filePath, 'appended');

        } catch (error) {
            return InjectionResult.failed(filePath, error.message);
        }
    }

    /**
     * Prepend content to beginning of file (after any shebang or package declaration)
     *
     * @param {string} filePath - Path to file
     * @param {Object} options - Prepend options
     * @param {string} options.content - Content to prepend
     * @param {string} options.idempotencyCheck - String to check for existing content
     * @param {string} options.afterPattern - Pattern to insert after (e.g., package declaration)
     * @returns {InjectionResult}
     */
    async prependContent(filePath, options) {
        const { content, idempotencyCheck, afterPattern } = options;

        try {
            if (!await fs.pathExists(filePath)) {
                return InjectionResult.failed(filePath, 'File not found');
            }

            let fileContent = await fs.readFile(filePath, 'utf8');

            // Idempotency check
            if (idempotencyCheck && this.contentExists(fileContent, idempotencyCheck)) {
                this.log(chalk.gray(`  ⏭  Skipped (already exists): ${path.basename(filePath)}`));
                return InjectionResult.skipped(filePath, 'Content already exists');
            }

            let newContent;
            if (afterPattern) {
                const regex = afterPattern instanceof RegExp ? afterPattern : new RegExp(afterPattern);
                const match = fileContent.match(regex);

                if (match) {
                    const insertIndex = match.index + match[0].length;
                    newContent = fileContent.slice(0, insertIndex) + '\n' + content + fileContent.slice(insertIndex);
                } else {
                    newContent = content + '\n' + fileContent;
                }
            } else {
                newContent = content + '\n' + fileContent;
            }

            await this.backup(filePath);
            await this.writeFile(filePath, newContent);

            this.log(chalk.green(`  ✓ Prepended to: ${path.basename(filePath)}`), true);
            return InjectionResult.success(filePath, 'prepended');

        } catch (error) {
            return InjectionResult.failed(filePath, error.message);
        }
    }

    /**
     * Add imports to a source file (Java, Kotlin, Swift, Obj-C)
     *
     * @param {string} filePath - Path to source file
     * @param {Object} options - Import options
     * @param {string[]} options.imports - Array of import statements
     * @param {string} options.language - 'java', 'kotlin', 'swift', or 'objc'
     * @returns {InjectionResult}
     */
    async addImports(filePath, options) {
        const { imports, language } = options;

        try {
            if (!await fs.pathExists(filePath)) {
                return InjectionResult.failed(filePath, 'File not found');
            }

            let fileContent = await fs.readFile(filePath, 'utf8');
            let modified = false;
            let newImports = [];

            for (const importStatement of imports) {
                // Check if import already exists
                const importKey = this.extractImportKey(importStatement, language);
                if (!this.contentExists(fileContent, importKey)) {
                    newImports.push(importStatement);
                }
            }

            if (newImports.length === 0) {
                this.log(chalk.gray(`  ⏭  Skipped imports (already exist): ${path.basename(filePath)}`));
                return InjectionResult.skipped(filePath, 'All imports already exist');
            }

            // Find insertion point based on language
            let insertPattern;
            switch (language) {
                case 'java':
                case 'kotlin':
                    // Insert after package declaration
                    insertPattern = /^package\s+[^;]+;?\s*\n/m;
                    break;
                case 'swift':
                    // Insert after existing imports or at top
                    insertPattern = /^import\s+\w+\s*\n/m;
                    break;
                case 'objc':
                    // Insert after existing #import statements
                    insertPattern = /#import\s+[<"][^>"]+[>"]\s*\n/;
                    break;
                default:
                    insertPattern = null;
            }

            const importBlock = newImports.join('\n') + '\n';

            if (insertPattern) {
                const match = fileContent.match(insertPattern);
                if (match) {
                    // Find the last match
                    let lastMatch = match;
                    let searchContent = fileContent;
                    let globalOffset = 0;

                    const globalRegex = new RegExp(insertPattern.source, 'gm');
                    let m;
                    while ((m = globalRegex.exec(fileContent)) !== null) {
                        lastMatch = m;
                    }

                    const insertIndex = lastMatch.index + lastMatch[0].length;
                    fileContent = fileContent.slice(0, insertIndex) + importBlock + fileContent.slice(insertIndex);
                    modified = true;
                }
            }

            if (!modified) {
                // Fallback: prepend to file
                fileContent = importBlock + fileContent;
            }

            await this.backup(filePath);
            await this.writeFile(filePath, fileContent);

            this.log(chalk.green(`  ✓ Added ${newImports.length} import(s) to: ${path.basename(filePath)}`), true);
            return InjectionResult.success(filePath, `added ${newImports.length} imports`);

        } catch (error) {
            return InjectionResult.failed(filePath, error.message);
        }
    }

    /**
     * Extract the key part of an import statement for idempotency check
     */
    extractImportKey(importStatement, language) {
        switch (language) {
            case 'java':
            case 'kotlin':
                // Extract class name from "import com.package.Class;"
                const javaMatch = importStatement.match(/import\s+(?:static\s+)?([^;]+)/);
                return javaMatch ? javaMatch[1].trim() : importStatement;
            case 'swift':
                // Extract module name from "import Module"
                const swiftMatch = importStatement.match(/import\s+(\w+)/);
                return swiftMatch ? swiftMatch[1] : importStatement;
            case 'objc':
                // Extract header from "#import <Header.h>" or "#import \"Header.h\""
                const objcMatch = importStatement.match(/#import\s+[<"]([^>"]+)[>"]/);
                return objcMatch ? objcMatch[1] : importStatement;
            default:
                return importStatement;
        }
    }

    /**
     * Copy a file with optional transformations
     *
     * @param {string} sourcePath - Source file path
     * @param {string} targetPath - Target file path
     * @param {Object} options - Copy options
     * @param {Function} options.transform - Transform function (content) => newContent
     * @param {boolean} options.overwrite - Whether to overwrite existing file
     * @returns {InjectionResult}
     */
    async copyFile(sourcePath, targetPath, options = {}) {
        const { transform, overwrite = false } = options;

        try {
            if (!await fs.pathExists(sourcePath)) {
                return InjectionResult.failed(targetPath, `Source file not found: ${sourcePath}`);
            }

            // Check if target exists
            if (await fs.pathExists(targetPath) && !overwrite) {
                this.log(chalk.gray(`  ⏭  Skipped (already exists): ${path.basename(targetPath)}`));
                return InjectionResult.skipped(targetPath, 'File already exists');
            }

            let content = await fs.readFile(sourcePath, 'utf8');

            // Apply transformation if provided
            if (transform && typeof transform === 'function') {
                content = transform(content);
            }

            // Ensure directory exists and write
            await fs.ensureDir(path.dirname(targetPath));

            if (this.dryRun) {
                this.log(chalk.yellow(`  [DRY RUN] Would create: ${targetPath}`));
            } else {
                await fs.writeFile(targetPath, content, 'utf8');
                this.log(chalk.green(`  ✓ Created: ${path.basename(targetPath)}`), true);
            }

            return InjectionResult.success(targetPath, 'created');

        } catch (error) {
            return InjectionResult.failed(targetPath, error.message);
        }
    }

    /**
     * Check if a file contains a specific marker (for verification)
     *
     * @param {string} filePath - Path to file
     * @param {string} marker - String to search for
     * @returns {Object} { exists: boolean, filePath: string }
     */
    async checkMarker(filePath, marker) {
        try {
            if (!await fs.pathExists(filePath)) {
                return { exists: false, filePath, reason: 'File not found' };
            }

            const content = await fs.readFile(filePath, 'utf8');
            const exists = this.contentExists(content, marker);

            return { exists, filePath };
        } catch (error) {
            return { exists: false, filePath, reason: error.message };
        }
    }

    /**
     * Get summary of all operations performed
     *
     * @returns {Object} Summary object
     */
    getSummary() {
        const modified = this.results.filter(r => r.success && !r.skipped);
        const skipped = this.results.filter(r => r.skipped);
        const failed = this.results.filter(r => !r.success);

        return {
            total: this.results.length,
            modified: modified.length,
            skipped: skipped.length,
            failed: failed.length,
            modifiedFiles: modified.map(r => r.filePath),
            skippedFiles: skipped.map(r => r.filePath),
            failedFiles: failed.map(r => ({ path: r.filePath, reason: r.reason }))
        };
    }
}

// Export both class and convenience functions
module.exports = ContentInjector;
module.exports.InjectionResult = InjectionResult;

/**
 * Convenience function for one-off injections
 */
module.exports.injectContent = async (filePath, options) => {
    const injector = new ContentInjector({ verbose: true });
    return injector.injectContent(filePath, options);
};

module.exports.appendContent = async (filePath, options) => {
    const injector = new ContentInjector({ verbose: true });
    return injector.appendContent(filePath, options);
};

module.exports.copyFile = async (sourcePath, targetPath, options) => {
    const injector = new ContentInjector({ verbose: true });
    return injector.copyFile(sourcePath, targetPath, options);
};
