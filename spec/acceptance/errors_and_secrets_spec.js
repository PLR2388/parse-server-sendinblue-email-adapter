"use strict";

/**
 * @module Errors and secrets
 * @description index.js is loaded fresh.
 *  - fake SDK (as in spec/acceptance/brevo_client_spec.js): the configuration errors, and what is printed when a
 *    send fails, with an error built by the test;
 *  - real SDK with a failing fake globalThis.fetch (it answers 401): the key must not leak from a real SDK error.
 * This spec loads the real SDK and replaces globalThis.fetch (and restores it). It reads no environment variable
 * and no file, and makes no network call. Every console method a test checks is spied for the test (Jasmine puts it back).
 *
 * Note on the "control" assertions: the real SDK's 401 error does not hold the key, so "the console and the rejection
 * hold no key" would be true whatever the adapter prints. The tests therefore also require the adapter's failure line to be what
 * was printed: it proves the console check looks at the failure print.
 */
const util = require("node:util");
const Module = require("module");

const INDEX = require.resolve("../../index.js");
const SDK_NAME = "@getbrevo/brevo";

const KEY = "xkeysib-TEST-SECRET-0123456789";
const LINE = "SendinBlueAdapter send failed: ";
const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug"];
const OTHER_CONSOLE_METHODS = CONSOLE_METHODS.filter(name => name !== "log");

const MESSAGE_REQUIRED = "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.";
const MESSAGE_RESET = "If passwordResetTemplateId is not set, you have to define passwordResetSubject, passwordResetTextPart and passwordResetHtmlPart.";
const MESSAGE_VERIFY = "If verificationEmailTemplateId is not set, you have to define verificationEmailSubject, verificationEmailTextPart and verificationEmailHtmlPart.";

/** The fake SDK: exports only { BrevoClient }; every instance has its own spy. */
const createFakeSdk = () => {
    const fake = {
        clients: [],
        sendImpl: () => Promise.resolve({ messageId: "<id@test>" })
    };
    class BrevoClient {
        constructor() {
            this.transactionalEmails = {
                sendTransacEmail: jasmine.createSpy("sendTransacEmail").and.callFake((...a) => fake.sendImpl(...a))
            };
            fake.clients.push(this);
        }
    }
    fake.sdk = { BrevoClient };
    return fake;
};

/** Load index.js fresh, with the fake SDK for its one require, then restore require and the cache. */
const loadIndexWithFake = (fake) => {
    const originalRequire = Module.prototype.require;
    delete require.cache[INDEX];
    Module.prototype.require = function (request) {
        if (request === SDK_NAME) {
            return fake.sdk;
        }
        return originalRequire.apply(this, arguments);
    };
    try {
        return require(INDEX);
    } finally {
        Module.prototype.require = originalRequire;
        delete require.cache[INDEX];
    }
};

/** Load index.js fresh against the REAL SDK, with a failing fake globalThis.fetch set before the SDK is loaded. */
const withFailingRealSdk = async (run) => {
    const calls = [];
    const originalFetch = globalThis.fetch;
    const sdkPath = require.resolve(SDK_NAME);
    globalThis.fetch = (...args) => {
        calls.push(args);
        return Promise.resolve(new Response('{"code":"unauthorized","message":"Key not found"}', {
            status: 401,
            headers: { "content-type": "application/json" }
        }));
    };
    delete require.cache[INDEX];
    delete require.cache[sdkPath];
    try {
        return await run(require(INDEX), calls);
    } finally {
        globalThis.fetch = originalFetch;
        delete require.cache[INDEX];
        delete require.cache[sdkPath];
    }
};

const headerOf = (fetchArgs, name) => {
    const [input, init = {}] = fetchArgs;
    return new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : init.headers).get(name);
};

const createOptions = (overrides = {}) => ({
    apiKey: KEY,
    fromName: "Test Sender",
    fromEmail: "sender@example.test",
    hostUrl: "https://host.example.test",
    translation: { default: "en", locale: "locale" },
    passwordResetSubject: { en: "Reset subj" },
    passwordResetTextPart: { en: "Reset text" },
    passwordResetHtmlPart: { en: "<p>Reset html</p>" },
    verificationEmailSubject: { en: "Verify subj" },
    verificationEmailTextPart: { en: "Verify text" },
    verificationEmailHtmlPart: { en: "<p>Verify html</p>" },
    ...overrides
});

const createOptionsWithTemplates = (overrides = {}) => createOptions({
    passwordResetTemplateId: { en: 11 },
    verificationEmailTemplateId: { en: 22 },
    ...overrides
});

const without = (key, base = createOptions()) => {
    const copy = { ...base };
    delete copy[key];
    return copy;
};

const createMail = (overrides = {}) => {
    const data = { email: "user@example.test", username: "testuser", firstName: "Fred", locale: "en" };
    return {
        user: { get: (key) => data[key] },
        appName: "Test App",
        link: "https://example.test/reset?token=abc",
        to: "mail-to@example.test",
        ...overrides
    };
};

// The five ways to send. "mode" tells which options the adapter needs for the send to be in that mode.
const SENDS = [
    { label: "sendMail", mode: "plain", run: (adapter, mail) => adapter.sendMail({ ...mail, subject: "Sub", text: "Txt", html: "<b>Html</b>" }) },
    { label: "sendPasswordResetEmail (template)", mode: "template", run: (adapter, mail) => adapter.sendPasswordResetEmail(mail) },
    { label: "sendPasswordResetEmail (plain)", mode: "plain", run: (adapter, mail) => adapter.sendPasswordResetEmail(mail) },
    { label: "sendVerificationEmail (template)", mode: "template", run: (adapter, mail) => adapter.sendVerificationEmail(mail) },
    { label: "sendVerificationEmail (plain)", mode: "plain", run: (adapter, mail) => adapter.sendVerificationEmail(mail) }
];

/** Await a send; return what happened instead of throwing. */
const attempt = async (start) => {
    try {
        await start();
    } catch (e) {
        return { rejected: true, error: e };
    }
    return { rejected: false };
};

const spyOnConsole = () => Object.fromEntries(CONSOLE_METHODS.map(name => [name, spyOn(console, name)]));
const resetConsole = (spies) => Object.values(spies).forEach(spy => spy.calls.reset());
const consoleArgs = (spies) => CONSOLE_METHODS.flatMap(name => spies[name].calls.allArgs().flat());

/** Exactly one console.log call, with exactly one argument, a string. Returns that string. */
const printedLine = (spies, context) => {
    expect(spies.log.calls.count()).withContext(`${context}: console.log calls`).toBe(1);
    const args = spies.log.calls.count() > 0 ? spies.log.calls.argsFor(0) : [];
    expect(args.length).withContext(`${context}: console.log arguments`).toBe(1);
    expect(typeof args[0]).withContext(`${context}: the argument of console.log`).toBe("string");
    return String(args[0]);
};

const expectOtherConsoleMethodsSilent = (spies, context) => OTHER_CONSOLE_METHODS.forEach(name => {
    expect(spies[name].calls.count()).withContext(`${context}: console.${name} calls`).toBe(0);
});

/** The key is in no console argument and not in the rejected value. */
const expectNoKey = (spies, rejected, context) => {
    consoleArgs(spies).forEach(arg => {
        expect(util.inspect(arg, { depth: null })).withContext(`${context}: a console argument`).not.toContain(KEY);
    });
    expect(util.inspect(rejected, { depth: null, showHidden: true })).withContext(`${context}: the rejected value`).not.toContain(KEY);
    expect(String(rejected && rejected.message)).withContext(`${context}: rejected.message`).not.toContain(KEY);
    expect(String(rejected && rejected.stack)).withContext(`${context}: rejected.stack`).not.toContain(KEY);
};

describe("errors and secrets", () => {
    let fake;
    let sendinBlueAdapter;

    const makeAdapter = (send, overrides) => sendinBlueAdapter(
        send.mode === "template" ? createOptionsWithTemplates(overrides) : createOptions(overrides)
    );
    const lastSendSpy = () => fake.clients[fake.clients.length - 1].transactionalEmails.sendTransacEmail;

    beforeEach(() => {
        fake = createFakeSdk();
        sendinBlueAdapter = loadIndexWithFake(fake);
    });

    describe("configuration errors are Error objects with the current texts", () => {
        it("each configuration error is an Error object with the current text", () => {
            const cases = [
                ["null options", null, MESSAGE_REQUIRED],
                ["undefined options", undefined, MESSAGE_REQUIRED],
                ["empty options", {}, MESSAGE_REQUIRED],
                ["no apiKey", without("apiKey"), MESSAGE_REQUIRED],
                ["no fromName", without("fromName"), MESSAGE_REQUIRED],
                ["no fromEmail", without("fromEmail"), MESSAGE_REQUIRED],
                ["no translation", without("translation"), MESSAGE_REQUIRED],
                ["no translation.default", createOptions({ translation: { locale: "locale" } }), MESSAGE_REQUIRED],
                ["no passwordResetTemplateId, no passwordResetSubject", without("passwordResetSubject"), MESSAGE_RESET],
                ["no passwordResetTemplateId, no passwordResetTextPart", without("passwordResetTextPart"), MESSAGE_RESET],
                ["no passwordResetTemplateId, no passwordResetHtmlPart", without("passwordResetHtmlPart"), MESSAGE_RESET],
                ["no verificationEmailTemplateId, no verificationEmailSubject", without("verificationEmailSubject"), MESSAGE_VERIFY],
                ["no verificationEmailTemplateId, no verificationEmailTextPart", without("verificationEmailTextPart"), MESSAGE_VERIFY],
                ["no verificationEmailTemplateId, no verificationEmailHtmlPart", without("verificationEmailHtmlPart"), MESSAGE_VERIFY]
            ];
            cases.forEach(([label, options, message]) => {
                let threw = false;
                let thrown;
                try {
                    sendinBlueAdapter(options);
                } catch (e) {
                    threw = true;
                    thrown = e;
                }
                expect(threw).withContext(`${label}: the factory throws`).toBe(true);
                expect(thrown instanceof Error).withContext(`${label}: the thrown value is an Error`).toBe(true);
                expect(thrown && thrown.message).withContext(`${label}: .message`).toBe(message);
            });

            // control: with a template id the three parts are not needed, so the template checks do not throw
            const noParts = (prefix) => ["Subject", "TextPart", "HtmlPart"].reduce((acc, part) => without(`${prefix}${part}`, acc), createOptions());
            expect(() => sendinBlueAdapter({ ...noParts("passwordReset"), passwordResetTemplateId: { en: 11 } })).not.toThrow();
            expect(() => sendinBlueAdapter({ ...noParts("verificationEmail"), verificationEmailTemplateId: { en: 22 } })).not.toThrow();
        });

        it("the errors are thrown by the factory call in the same order never at send time", async () => {
            const NOT_RETURNED = Symbol("not returned");
            const call = (options) => {
                let returned = NOT_RETURNED;
                let thrown;
                try {
                    returned = sendinBlueAdapter(options);
                } catch (e) {
                    thrown = e;
                }
                return { returned, thrown };
            };
            const badRequired = without("apiKey");
            const badReset = without("passwordResetSubject", badRequired);
            const badAll = without("verificationEmailSubject", badReset);
            const cases = [
                // all three checks fail: the required options come first
                ["required + reset + verification", badAll, MESSAGE_REQUIRED],
                // reset and verification fail: the reset check comes first
                ["reset + verification", without("verificationEmailSubject", without("passwordResetSubject")), MESSAGE_RESET],
                ["verification only", without("verificationEmailSubject"), MESSAGE_VERIFY]
            ];
            cases.forEach(([label, options, message]) => {
                const { returned, thrown } = call(options);
                // thrown by the call itself: the factory returned nothing, and the error did not come back in a promise
                expect(returned).withContext(`${label}: the call returns nothing`).toBe(NOT_RETURNED);
                expect(thrown instanceof Error).withContext(`${label}: the thrown value is an Error`).toBe(true);
                expect(thrown && thrown.message).withContext(`${label}: .message`).toBe(message);
            });

            // never at send time: with good options the factory does not throw, and a send does not either
            const good = call(createOptions());
            expect(good.thrown).toBeUndefined();
            await expectAsync(good.returned.sendMail({ ...createMail(), subject: "S", text: "T", html: "H" })).toBeResolved();
        });
    });

    describe("a failed send never exposes the API key", () => {
        // the failure line is the control, see the module comment
        it("real SDK 401 sendMail keeps the key out of the console and the rejection", async () => {
            await withFailingRealSdk(async (factory, calls) => {
                const spies = spyOnConsole();
                const adapter = factory(createOptions());
                const outcome = await attempt(() => SENDS[0].run(adapter, createMail()));

                expect(outcome.rejected).withContext("sendMail rejects").toBe(true);
                // control: the key was really in play (sent as the api-key header), and the failure was printed
                expect(calls.some(args => headerOf(args, "api-key") === KEY)).withContext("the fake fetch got the key").toBe(true);
                printedLine(spies, "sendMail");
                expectNoKey(spies, outcome.error, "sendMail");
            });
        });

        it("real SDK 401 template verification and plain password reset keep the key out", async () => {
            await withFailingRealSdk(async (factory, calls) => {
                const spies = spyOnConsole();
                // verification in template mode, password reset in plain mode
                const adapter = factory(createOptions({ verificationEmailTemplateId: { en: 22 } }));
                const flows = [
                    { label: "sendVerificationEmail (template)", run: () => adapter.sendVerificationEmail(createMail()) },
                    { label: "sendPasswordResetEmail (plain)", run: () => adapter.sendPasswordResetEmail(createMail()) }
                ];
                for (const flow of flows) {
                    resetConsole(spies);
                    calls.length = 0;
                    const outcome = await attempt(flow.run);

                    expect(outcome.rejected).withContext(`${flow.label} rejects`).toBe(true);
                    expect(calls.some(args => headerOf(args, "api-key") === KEY)).withContext(`${flow.label}: the fake fetch got the key`).toBe(true);
                    printedLine(spies, flow.label);
                    expectNoKey(spies, outcome.error, flow.label);
                }
            });
        });

        it("a key in the error message is masked in the line and the rejection is the same object", async () => {
            const spies = spyOnConsole();
            for (const send of SENDS) {
                resetConsole(spies);
                const adapter = makeAdapter(send);
                const err = Object.assign(new Error(`bad key ${KEY}`), { statusCode: 401 });
                lastSendSpy().and.returnValue(Promise.reject(err));
                const outcome = await attempt(() => send.run(adapter, createMail()));

                expect(outcome.rejected).withContext(`${send.label} rejects`).toBe(true);
                expect(outcome.error).withContext(`${send.label}: the rejection is the SDK's own object`).toBe(err);
                expect(printedLine(spies, send.label)).withContext(`${send.label}: the line`).toBe(`${LINE}401 bad key ***`);
                consoleArgs(spies).forEach(arg => {
                    expect(util.inspect(arg, { depth: null })).withContext(`${send.label}: a console argument`).not.toContain(KEY);
                });
            }

            // every occurrence of the key is masked, not only the first one
            resetConsole(spies);
            const adapter = sendinBlueAdapter(createOptions());
            lastSendSpy().and.returnValue(Promise.reject(Object.assign(new Error(`${KEY} and ${KEY}`), { statusCode: 401 })));
            await attempt(() => adapter.sendMail({ ...createMail(), subject: "S", text: "T", html: "H" }));
            expect(printedLine(spies, "two occurrences")).toBe(`${LINE}401 *** and ***`);
        });
    });

    describe("what is printed on a failure is the status and the message", () => {
        it("one console.log line with the status and the message", async () => {
            const cases = [
                { label: "statusCode 503", build: () => Object.assign(new Error("send failure"), { statusCode: 503 }), line: `${LINE}503 send failure` },
                { label: "no statusCode, no status", build: () => new Error("send failure"), line: `${LINE}no status send failure` },
                { label: "status only", build: () => Object.assign(new Error("send failure"), { status: 429 }), line: `${LINE}429 send failure` },
                { label: "statusCode wins over status", build: () => Object.assign(new Error("send failure"), { statusCode: 503, status: 500 }), line: `${LINE}503 send failure` },
                { label: "a rejection that is a string", build: () => "plain string failure", line: `${LINE}no status plain string failure` }
            ];
            const spies = spyOnConsole();
            for (const send of SENDS) {
                for (const item of cases) {
                    const context = `${send.label}, ${item.label}`;
                    resetConsole(spies);
                    const adapter = makeAdapter(send);
                    const err = item.build();
                    lastSendSpy().and.returnValue(Promise.reject(err));
                    const outcome = await attempt(() => send.run(adapter, createMail()));

                    expect(outcome.rejected).withContext(`${context}: rejects`).toBe(true);
                    expect(outcome.error).withContext(`${context}: the rejection is the SDK's own value`).toBe(err);
                    expect(printedLine(spies, context)).withContext(`${context}: the line`).toBe(item.line);
                    expectOtherConsoleMethodsSilent(spies, context);
                }
            }
        });

        it("real SDK 401 prints one line that starts with the status", async () => {
            await withFailingRealSdk(async (factory) => {
                const spies = spyOnConsole();
                const adapter = factory(createOptions());
                const outcome = await attempt(() => SENDS[0].run(adapter, createMail()));

                expect(outcome.rejected).withContext("sendMail rejects").toBe(true);
                const line = printedLine(spies, "sendMail");
                expect(line.startsWith(`${LINE}401 `)).withContext(`the line starts with "${LINE}401 ": ${line}`).toBe(true);
                expectOtherConsoleMethodsSilent(spies, "sendMail");
            });
        });

        // the failed send first is the control: it proves the spies see what the adapter prints
        it("a successful send calls no console method", async () => {
            const spies = spyOnConsole();
            for (const send of SENDS) {
                resetConsole(spies);
                const adapter = makeAdapter(send);

                // control: a failure prints the one line
                lastSendSpy().and.returnValue(Promise.reject(Object.assign(new Error("send failure"), { statusCode: 503 })));
                const failed = await attempt(() => send.run(adapter, createMail()));
                expect(failed.rejected).withContext(`${send.label}: the failure rejects`).toBe(true);
                expect(printedLine(spies, send.label)).withContext(`${send.label}: the line`).toBe(`${LINE}503 send failure`);
                resetConsole(spies);

                // a success prints nothing
                const reply = { messageId: "<ok@test>" };
                lastSendSpy().and.returnValue(Promise.resolve(reply));
                const result = await send.run(adapter, createMail());
                expect(result).withContext(`${send.label}: the SDK's reply is passed on`).toBe(reply);
                CONSOLE_METHODS.forEach(name => {
                    expect(spies[name].calls.count()).withContext(`${send.label}: console.${name} calls on success`).toBe(0);
                });
            }
        });
    });
});
