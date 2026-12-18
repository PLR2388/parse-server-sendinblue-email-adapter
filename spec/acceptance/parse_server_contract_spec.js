"use strict";

/**
 * @module The Parse Server contract
 * @description The adapter is loaded the way Parse Server 9.12.0
 * loads an email adapter (`emailAdapter: { module, options }`), with fixtures copied from Parse Server's source.
 * parse-server is not installed: every copy below names the version and the src/... file and lines.
 * This spec reads package.json, loads the real SDK and replaces globalThis.fetch (it
 * restores it). It reads no environment variable and makes no network call.
 */
const INDEX = require.resolve("../../index.js");
const SDK = require.resolve("@getbrevo/brevo");

// ---------------------------------------------------------------------------------------------------------------
// Copied from Parse Server 9.12.0, src/Adapters/AdapterLoader.js:12-46. Only the TypeScript is removed: `export`,
// `<T>` and `: T` (the lines are copied as they are, 2-space indent and single quotes). `loadModule` (same file, line 48) is not copied.
// ---------------------------------------------------------------------------------------------------------------
function loadAdapter(adapter, defaultAdapter, options) {
  if (!adapter) {
    if (!defaultAdapter) {
      return options;
    }
    // Load from the default adapter when no adapter is set
    return loadAdapter(defaultAdapter, undefined, options);
  } else if (typeof adapter === 'function') {
    try {
      return adapter(options);
    } catch (e) {
      if (e.name === 'TypeError') {
        var Adapter = adapter;
        return new Adapter(options);
      } else {
        throw e;
      }
    }
  } else if (typeof adapter === 'string') {
    adapter = require(adapter);
    // If it's define as a module, get the default
    if (adapter.default) {
      adapter = adapter.default;
    }
    return loadAdapter(adapter, undefined, options);
  } else if (adapter.module) {
    return loadAdapter(adapter.module, undefined, adapter.options);
  } else if (adapter.class) {
    return loadAdapter(adapter.class, undefined, adapter.options);
  } else if (adapter.adapter) {
    return loadAdapter(adapter.adapter, undefined, adapter.options);
  }
  // return the adapter as provided
  return adapter;
}

// Parse Server 9.12.0, src/Controllers/UserController.js:205-209 (sendVerificationEmail is called with this object)
const verificationMail = user => ({
    appName: "MyApp",
    link: "https://example.com/verify?token=t",
    user
});

// Parse Server 9.12.0, src/Controllers/UserController.js:319-323 (sendPasswordResetEmail is called with this object)
const resetMail = user => ({
    appName: "MyApp",
    link: "https://example.com/reset?token=t",
    user
});

// Parse Server 9.12.0, src/cloud-code/Parse.Cloud.js:629-634 (the Parse.Cloud.sendEmail example: sendMail gets this
// object as it is: no user, appName or link)
const cloudEmail = () => ({
    from: "Example <test@example.com>",
    to: "contact@example.com",
    subject: "Test email",
    text: "This email is a test."
});

// Not a Parse.Object: parse-server is not installed
const createUser = () => ({
    get: jasmine.createSpy("get").and.callFake(k => ({ email: "jane@example.com", username: "jane" })[k])
});

// The three methods and the fixture Parse Server 9.12.0 calls each with
const CALLS = [
    { method: "sendVerificationEmail", mail: () => verificationMail(createUser()), withoutUser: () => { const m = verificationMail(createUser()); delete m.user; return m; } },
    { method: "sendPasswordResetEmail", mail: () => resetMail(createUser()), withoutUser: () => { const m = resetMail(createUser()); delete m.user; return m; } },
    { method: "sendMail", mail: () => cloudEmail(), withoutUser: () => cloudEmail() }
];

const createOptions = () => ({
    apiKey: "test-api-key",
    fromName: "Test Sender",
    fromEmail: "sender@example.test",
    translation: { default: "en" },
    passwordResetTemplateId: { en: 1 },
    verificationEmailSubject: { en: "Verify {{ params.username }}" },
    verificationEmailTextPart: { en: "Hello {{ params.username }}, verify: {{ params.link }}" },
    verificationEmailHtmlPart: { en: "<p>Hello {{ params.username }}</p>" }
});

describe("Parse Server contract (parse-server 9.12.0)", () => {
    let originalFetch;
    let reply; // what the fake fetch answers: { status, body }

    // The default answer is a 201 with a messageId; the failing answer is a 401 (never a 5xx: the SDK would retry)
    const OK = { status: 201, body: "{\"messageId\":\"<id@test>\"}" };
    const UNAUTHORIZED = { status: 401, body: "{\"code\":\"unauthorized\",\"message\":\"Key not found\"}" };

    /** Load the adapter the way Parse Server does: src/Controllers/index.js:103, loadAdapter(emailAdapter). */
    const loadLikeParseServer = () => loadAdapter({ module: INDEX, options: createOptions() });

    beforeEach(() => {
        reply = OK;
        originalFetch = globalThis.fetch;
        globalThis.fetch = () => Promise.resolve(new Response(reply.body, {
            status: reply.status,
            headers: { "content-type": "application/json" }
        }));
        // the fake is in place before the SDK and index.js are loaded
        delete require.cache[SDK];
        delete require.cache[INDEX];
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        delete require.cache[SDK];
        delete require.cache[INDEX];
    });

    describe("loading the adapter the way Parse Server does", () => {
        // One test for both: a wrong index.js export or a wrong package.json dependency turns it red
        it("loadAdapter with module and options gives the three methods and parse-server is not a dependency", () => {
            const adapter = loadLikeParseServer();
            expect(adapter).toEqual(jasmine.any(Object));
            expect(typeof adapter.sendMail).toBe("function");
            expect(typeof adapter.sendPasswordResetEmail).toBe("function");
            expect(typeof adapter.sendVerificationEmail).toBe("function");
            const pkg = require("../../package.json");
            for (const kind of ["dependencies", "devDependencies", "optionalDependencies"]) {
                expect(Object.keys(pkg[kind] || {})).not.toContain("parse-server");
            }
        });
    });

    describe("each method returns a promise", () => {
        it("each method returns a promise with the Parse Server fixture", async () => {
            const adapter = loadLikeParseServer();
            const promises = CALLS.map(({ method, mail }) => adapter[method](mail()));
            CALLS.forEach(({ method }, i) => {
                expect(promises[i] instanceof Promise).withContext(method).toBe(true);
            });
            await Promise.allSettled(promises);
        });

        it("each promise resolves to the SDK reply on success", async () => {
            const adapter = loadLikeParseServer();
            for (const { method, mail } of CALLS) {
                const result = await adapter[method](mail());
                expect(result).withContext(method).toEqual({ messageId: "<id@test>" });
            }
        });

        it("each promise is rejected when the SDK fails", async () => {
            spyOn(console, "log");
            const adapter = loadLikeParseServer();
            reply = UNAUTHORIZED;
            for (const { method, mail } of CALLS) {
                await expectAsync(adapter[method](mail())).withContext(method).toBeRejected();
            }
        });
    });

    describe("a message without user", () => {
        for (const { method, withoutUser } of CALLS) {
            it(`${method} with no user does not throw and resolves`, async () => {
                const adapter = loadLikeParseServer();
                let promise;
                expect(() => {
                    promise = adapter[method](withoutUser());
                }).not.toThrow();
                await expectAsync(promise).toBeResolved();
            });
        }
    });
});
