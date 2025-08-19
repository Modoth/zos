/**
 * TSRunner v4.2 (Full Sourcemap Support)
 * A robust framework for in-browser TypeScript that provides a full debugging experience.
 * It only loads esbuild when needed and generates inline sourcemaps.
 */
class TSRunner {
    constructor(options = {}) {
        this.config = {
            selector: 'script[type="text/typescript"]',
            esbuildScriptUrl: '/cdn/unpkg.com/esbuild-wasm@0.25.9/lib/browser.min.js',
            esbuildWasmUrl: '/cdn/unpkg.com/esbuild-wasm@0.25.9/esbuild.wasm',
            // --- NEW: Sourcemap configuration ---
            sourcemap: true, // Set to false to disable sourcemaps
            ...options,
        };
        this.fetchCache = new Map();
        this._esbuildInitPromise = null;
    }

    _initializeEsbuild() {
        if (this._esbuildInitPromise) return this._esbuildInitPromise;
        this._esbuildInitPromise = (async () => {
            console.log("TSRunner: esbuild required, starting download and initialization...");
            if (!window.esbuild) await this._loadScript(this.config.esbuildScriptUrl);
            await window.esbuild.initialize({ wasmURL: this.config.esbuildWasmUrl });
            console.log("TSRunner: esbuild-wasm initialized successfully.");
        })();
        return this._esbuildInitPromise;
    }

    _loadScript(url) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = url;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`Failed to load script: ${url}`));
            document.head.appendChild(script);
        });
    }

    async run() {
        console.log(`TSRunner: Scanning for TypeScript scripts...`);
        const scripts = document.querySelectorAll(this.config.selector);
        if (scripts.length === 0) {
            console.log("TSRunner: No TypeScript scripts found. Framework is idle.");
            return;
        }
        console.log(`TSRunner: Found ${scripts.length} script(s). Initializing esbuild...`);
        try {
            await this._initializeEsbuild();
        } catch(err) {
            this._displayError(err);
            return;
        }
        for (const script of scripts) {
            try {
                const source = script.textContent || '';
                const entryPath = script.src || 'inline-script.ts';
                const bundledCode = await this._bundle(entryPath, source);
                this._executeModule(bundledCode);
            } catch (error) {
                this._displayError(error);
            }
        }
    }

    async _bundle(entryPath, source = '') {
        const self = this;
        try {
            const buildOptions = {
                entryPoints: [entryPath],
                bundle: true,
                write: false,
                format: 'esm',
                target: 'esnext',
                loader: { '.ts': 'ts' },
                plugins: [{
                    name: 'fetch-plugin',
                    setup(build) {
                        build.onResolve({ filter: /^inline-script\.ts$/ }, args => ({ path: args.path, namespace: 'inline-script' }));
                        build.onResolve({ filter: /.*/ }, async (args) => ({ path: new URL(args.path, args.importer || window.location.href).href, namespace: 'http-url' }));
                        build.onLoad({ filter: /.*/, namespace: 'inline-script' }, () => ({ contents: source, loader: 'ts' }));
                        build.onLoad({ filter: /.*/, namespace: 'http-url' }, async (args) => {
                            if (self.fetchCache.has(args.path)) return { contents: self.fetchCache.get(args.path), loader: 'ts' };
                            const res = await fetch(args.path);
                            if (!res.ok) throw new Error(`Could not fetch ${args.path}: ${res.status}`);
                            const contents = await res.text();
                            self.fetchCache.set(args.path, contents);
                            return { contents, loader: 'ts' };
                        });
                    },
                }],
            };

            // --- CHANGE: Conditionally add sourcemap option ---
            if (this.config.sourcemap) {
                buildOptions.sourcemap = 'inline';
            }
            
            const result = await window.esbuild.build(buildOptions);
            return result.outputFiles[0].text;
        } catch (error) {
            throw error;
        }
    }
    
    _executeModule(code) {
        // --- CHANGE: No longer need to add sourceURL. The inline sourcemap handles everything. ---
        const blob = new Blob([code], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        const script = document.createElement('script');
        script.type = 'module';
        script.src = url;
        document.head.appendChild(script);
        script.onload = () => URL.revokeObjectURL(url);
    }

    _displayError(error, context = {}) {
        // ... unchanged ...
        const message = `TSRunner Error: ${error.message}\n` + (context.source ? `Source: ${context.source}\n` : '');
        console.error(message, error);
        let errorBox = document.getElementById('ts-runner-error-box');
        if (!errorBox) {
            errorBox = document.createElement('div');
            errorBox.id = 'ts-runner-error-box';
            errorBox.style.cssText = `position: fixed; top: 0; left: 0; right: 0; background: #ffcccc; border-bottom: 2px solid #cc0000; color: #333; padding: 15px 20px; font-family: monospace; font-size: 14px; z-index: 99999; max-height: 50vh; overflow: auto;`;
            document.body.appendChild(errorBox);
        }
        const errorContent = document.createElement('pre');
        errorContent.style.cssText = 'margin: 0; white-space: pre-wrap;';
        errorContent.textContent = message;
        errorBox.appendChild(errorContent);
    }
}

window.addEventListener('DOMContentLoaded', () => {
    new TSRunner().run();
});