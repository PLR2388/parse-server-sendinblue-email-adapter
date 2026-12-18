"use strict";

/**
 * @module Port of index.js to the version 6 BrevoClient
 * @description index.js is loaded fresh with a fake
 * "@getbrevo/brevo" that exports only { BrevoClient }.
 * The tests that name the real SDK use a fake globalThis.fetch.
 */
const Module = require("module");
const path = require("node:path");
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const INDEX = require.resolve("../../index.js");
const SDK_NAME = "@getbrevo/brevo";
const CHILD_TIMEOUT_MS = 60000;

const MESSAGE_REQUIRED = "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.";
const MESSAGE_RESET = "If passwordResetTemplateId is not set, you have to define passwordResetSubject, passwordResetTextPart and passwordResetHtmlPart.";
const MESSAGE_VERIFY = "If verificationEmailTemplateId is not set, you have to define verificationEmailSubject, verificationEmailTextPart and verificationEmailHtmlPart.";

/** The fake SDK: exports only { BrevoClient }; every instance has its own spy. */
const createFakeSdk = () => {
    const fake = {
        clients: [],
        constructorArgs: [],
        sdkRequests: 0,
        sendImpl: () => Promise.resolve({ messageId: "<id@test>" })
    };
    class BrevoClient {
        constructor(...args) {
            fake.constructorArgs.push(args);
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
            fake.sdkRequests += 1;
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

/** Load index.js fresh against the REAL SDK, with a fake globalThis.fetch set before the factory runs. */
const withRealSdkAndFakeFetch = async (run) => {
    const calls = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (...args) => {
        calls.push(args);
        return Promise.resolve(new Response(JSON.stringify({ messageId: "<fetch@test>" }), {
            status: 201,
            headers: { "content-type": "application/json" }
        }));
    };
    delete require.cache[INDEX];
    try {
        return await run(require(INDEX), calls);
    } finally {
        globalThis.fetch = originalFetch;
        delete require.cache[INDEX];
    }
};

const headerOf = (fetchArgs, name) => {
    const [input, init = {}] = fetchArgs;
    return new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : init.headers).get(name);
};

const stripComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");

const FLOWS = [
    { method: "sendPasswordResetEmail", prefix: "passwordReset" },
    { method: "sendVerificationEmail", prefix: "verificationEmail" }
];

const createOptions = (overrides = {}) => ({
    apiKey: "key-test",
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

const createUser = (props = {}) => {
    const data = { email: "user@example.test", username: "testuser", firstName: "Fred", locale: "en", ...props };
    return { get: (key) => data[key] };
};

const createMail = (overrides = {}) => ({
    user: createUser(),
    appName: "Test App",
    link: "https://example.test/reset?token=abc",
    to: "mail-to@example.test",
    ...overrides
});

// The five ways to send. "mode" tells which options the adapter needs for the send to be in that mode.
const SENDS = [
    { label: "sendMail", mode: "plain", run: (adapter, mail) => adapter.sendMail({ ...mail, subject: "Sub", text: "Txt", html: "<b>Html</b>" }) },
    { label: "sendPasswordResetEmail (template)", mode: "template", run: (adapter, mail) => adapter.sendPasswordResetEmail(mail) },
    { label: "sendPasswordResetEmail (plain)", mode: "plain", run: (adapter, mail) => adapter.sendPasswordResetEmail(mail) },
    { label: "sendVerificationEmail (template)", mode: "template", run: (adapter, mail) => adapter.sendVerificationEmail(mail) },
    { label: "sendVerificationEmail (plain)", mode: "plain", run: (adapter, mail) => adapter.sendVerificationEmail(mail) }
];

describe("index.js uses the version 6 BrevoClient", () => {
    let fake;
    let sendinBlueAdapter;

    const makeAdapterFor = (send, overrides) => sendinBlueAdapter(
        send.mode === "template" ? createOptionsWithTemplates(overrides) : createOptions(overrides)
    );
    const sentArgs = () => fake.clients.flatMap(client => client.transactionalEmails.sendTransacEmail.calls.allArgs());
    const lastRequest = () => {
        const all = sentArgs();
        return all[all.length - 1][0];
    };

    beforeEach(() => {
        fake = createFakeSdk();
        sendinBlueAdapter = loadIndexWithFake(fake);
    });

    afterEach(() => {
        delete require.cache[INDEX];
    });

    describe("the documented client, built once and reused", () => {
        it("index.js requires the SDK synchronously and sends through BrevoClient", () => {
            expect(fake.sdkRequests).toBeGreaterThan(0);
            sinBlueAdapterIsBuiltFromTheFake();
        });

        it("source has no import and takes BrevoClient from require", () => {
            const source = stripComments(fs.readFileSync(INDEX, "utf8"));
            expect(source).toMatch(/\{[^}]*\bBrevoClient\b[^}]*\}\s*=\s*require\(\s*["']@getbrevo\/brevo["']\s*\)|require\(\s*["']@getbrevo\/brevo["']\s*\)\s*\.\s*BrevoClient/);
            expect(source).not.toMatch(/^\s*import\b/m);
            expect(source).not.toMatch(/\bimport\s*\(/);
        });

        it("all sends resolve when the SDK exports only BrevoClient", async () => {
            for (const send of SENDS) {
                const adapter = makeAdapterFor(send);
                await expectAsync(send.run(adapter, createMail())).toBeResolved();
            }
            const source = stripComments(fs.readFileSync(INDEX, "utf8"));
            expect(source).not.toMatch(/TransactionalEmailsApi|SendSmtpEmail|setApiKey/);
        });

        it("each send calls sendTransacEmail once with one plain object", async () => {
            for (const send of SENDS) {
                fake.clients.length = 0;
                const adapter = makeAdapterFor(send);
                await send.run(adapter, createMail());
                expect(fake.clients.length).withContext(send.label).toBe(1);
                const spy = fake.clients[0].transactionalEmails.sendTransacEmail;
                expect(spy.calls.count()).withContext(send.label).toBe(1);
                const args = spy.calls.mostRecent().args;
                expect(args.length).withContext(send.label).toBe(1);
                expect(typeof args[0]).withContext(send.label).toBe("object");
                expect(Object.getPrototypeOf(args[0])).withContext(send.label).toBe(Object.prototype);
            }
        });

        it("creating the adapter builds exactly one client before any send", () => {
            expect(fake.clients.length).toBe(0);
            sendinBlueAdapter(createOptions());
            expect(fake.clients.length).toBe(1);
            expect(fake.clients[0].transactionalEmails.sendTransacEmail).not.toHaveBeenCalled();
        });

        it("the constructor gets one object whose apiKey is options apiKey", () => {
            sendinBlueAdapter(createOptions({ apiKey: "key-5" }));
            expect(fake.constructorArgs.length).toBe(1);
            expect(fake.constructorArgs[0].length).toBe(1);
            expect(typeof fake.constructorArgs[0][0]).toBe("object");
            expect(fake.constructorArgs[0][0].apiKey).toBe("key-5");
        });

        it("one client is reused by all sends", async () => {
            const adapter = sendinBlueAdapter(createOptions({
                getIndividualOptions: (mail) => (mail.useTemplates
                    ? { passwordResetTemplateId: { en: 11 }, verificationEmailTemplateId: { en: 22 } }
                    : {})
            }));
            await adapter.sendMail(createMail({ subject: "S", text: "T", html: "H" }));
            await adapter.sendPasswordResetEmail(createMail({ useTemplates: true }));
            await adapter.sendPasswordResetEmail(createMail());
            await adapter.sendVerificationEmail(createMail({ useTemplates: true }));
            await adapter.sendVerificationEmail(createMail());
            expect(fake.constructorArgs.length).toBe(1);
            expect(fake.clients.length).toBe(1);
            const spy = fake.clients[0].transactionalEmails.sendTransacEmail;
            expect(spy.calls.count()).toBe(5);
            const modes = spy.calls.allArgs().map(([request]) => ("templateId" in request ? "template" : "plain"));
            expect(modes).toEqual(["plain", "template", "plain", "template", "plain"]);
        });

        it("two adapters with two keys build two clients and send each through its own", async () => {
            const adapterA = sendinBlueAdapter(createOptions({ apiKey: "key-A" }));
            const adapterB = sendinBlueAdapter(createOptions({ apiKey: "key-B" }));
            expect(fake.clients.length).toBe(2);
            expect(fake.constructorArgs.map(args => args[0].apiKey)).toEqual(["key-A", "key-B"]);
            const [spyA, spyB] = fake.clients.map(client => client.transactionalEmails.sendTransacEmail);
            await adapterA.sendMail(createMail({ subject: "A1" }));
            expect(spyA.calls.count()).toBe(1);
            expect(spyB.calls.count()).toBe(0);
            await adapterB.sendMail(createMail({ subject: "B1" }));
            await adapterA.sendMail(createMail({ subject: "A2" }));
            expect(spyA.calls.allArgs().map(([request]) => request.subject)).toEqual(["A1", "A2"]);
            expect(spyB.calls.allArgs().map(([request]) => request.subject)).toEqual(["B1"]);
            expect(fake.clients.length).toBe(2);
        });
    });

    describe("public behavior unchanged", () => {
        it("bad options throw the same strings and build no client", () => {
            // control: valid options do build a client, so "no client" below is not vacuous
            sendinBlueAdapter(createOptions());
            expect(fake.clients.length).toBe(1);

            const without = (key, options = createOptions()) => {
                const copy = { ...options };
                delete copy[key];
                return copy;
            };
            const cases = [
                [undefined, MESSAGE_REQUIRED],
                [{}, MESSAGE_REQUIRED],
                [without("apiKey"), MESSAGE_REQUIRED],
                [without("fromName"), MESSAGE_REQUIRED],
                [without("fromEmail"), MESSAGE_REQUIRED],
                [without("translation"), MESSAGE_REQUIRED],
                [createOptions({ translation: { locale: "locale" } }), MESSAGE_REQUIRED],
                [without("passwordResetSubject"), MESSAGE_RESET],
                [without("passwordResetTextPart"), MESSAGE_RESET],
                [without("passwordResetHtmlPart"), MESSAGE_RESET],
                [without("verificationEmailSubject"), MESSAGE_VERIFY],
                [without("verificationEmailTextPart"), MESSAGE_VERIFY],
                [without("verificationEmailHtmlPart"), MESSAGE_VERIFY],
                // order of the three checks: required options, then password reset, then verification
                [without("verificationEmailSubject", without("passwordResetSubject")), MESSAGE_RESET],
                [without("verificationEmailSubject", without("passwordResetSubject", without("apiKey"))), MESSAGE_REQUIRED]
            ];
            cases.forEach(([options, message], index) => {
                // the exact text, thrown as a string or as an Error that carries it
                let thrown;
                try {
                    sendinBlueAdapter(options);
                } catch (e) {
                    thrown = e;
                }
                expect(thrown instanceof Error ? thrown.message : thrown).withContext(`case ${index}`).toBe(message);
            });
            expect(fake.clients.length).toBe(1);
            expect(fake.constructorArgs.length).toBe(1);
        });

        it("getIndividualOptions apiKey builds no second client and keeps the key", async () => {
            const adapter = sendinBlueAdapter(createOptions({
                apiKey: "key-main",
                getIndividualOptions: () => ({ apiKey: "key-other", fromName: "Other name" })
            }));
            for (const send of SENDS.filter(item => item.mode === "plain")) {
                await send.run(adapter, createMail());
            }
            expect(fake.clients.length).toBe(1);
            expect(fake.constructorArgs.map(args => args[0].apiKey)).toEqual(["key-main"]);
            expect(fake.clients[0].transactionalEmails.sendTransacEmail.calls.count()).toBe(3);
        });

        it("getIndividualOptions apiKey does not change the api-key header", async () => {
            await withRealSdkAndFakeFetch(async (factory, calls) => {
                const adapter = factory(createOptions({
                    apiKey: "key-main-fetch",
                    getIndividualOptions: () => ({ apiKey: "key-other-fetch" })
                }));
                await adapter.sendMail(createMail({ subject: "S" }));
                expect(calls.length).toBe(1);
                expect(headerOf(calls[0], "api-key")).toBe("key-main-fetch");
            });
        });

        // the first part would pass with the SDK 3 code too: the awaits are what tell the two apart
        it("the factory is the export and returns a frozen object of three promise returning sends", async () => {
            expect(typeof sendinBlueAdapter).toBe("function");
            const adapter = sendinBlueAdapter(createOptions());
            expect(Object.isFrozen(adapter)).toBe(true);
            expect(Object.keys(adapter).sort()).toEqual(["sendMail", "sendPasswordResetEmail", "sendVerificationEmail"]);
            for (const name of Object.keys(adapter)) {
                const result = adapter[name](createMail({ subject: "S", text: "T", html: "H" }));
                expect(result instanceof Promise).withContext(name).toBe(true);
                await expectAsync(result).withContext(name).toBeResolved();
            }
        });

        it("a send resolves with exactly what sendTransacEmail resolved with", async () => {
            const reply = { messageId: "<11@test>", nested: { a: 1 } };
            fake.sendImpl = () => Promise.resolve(reply);
            for (const send of SENDS) {
                const adapter = makeAdapterFor(send);
                const result = await send.run(adapter, createMail());
                expect(result).withContext(send.label).toBe(reply);
            }
        });

        it("a rejection in template mode is logged and rethrown unchanged", async () => {
            const log = spyOn(console, "log");
            const error = new Error("brevo says no (template)");
            fake.sendImpl = () => Promise.reject(error);
            for (const send of SENDS.filter(item => item.mode === "template")) {
                log.calls.reset();
                const adapter = makeAdapterFor(send);
                let caught;
                try {
                    await send.run(adapter, createMail());
                } catch (e) {
                    caught = e;
                }
                expect(caught).withContext(send.label).toBe(error);
                // logged: what the line holds is checked in errors_and_secrets_spec.js
                expect(log).withContext(send.label).toHaveBeenCalled();
            }
        });

        it("a rejection in plain mode is logged and rethrown unchanged", async () => {
            const log = spyOn(console, "log");
            const error = new Error("brevo says no (plain)");
            fake.sendImpl = () => Promise.reject(error);
            for (const send of SENDS.filter(item => item.mode === "plain")) {
                log.calls.reset();
                const adapter = makeAdapterFor(send);
                let caught;
                try {
                    await send.run(adapter, createMail());
                } catch (e) {
                    caught = e;
                }
                expect(caught).withContext(send.label).toBe(error);
                // logged: what the line holds is checked in errors_and_secrets_spec.js
                expect(log).withContext(send.label).toHaveBeenCalled();
            }
        });

        it("apiKey option reaches the request as the api-key header", async () => {
            await withRealSdkAndFakeFetch(async (factory, calls) => {
                const adapter = factory(createOptions({ apiKey: "key-13" }));
                await adapter.sendMail(createMail({ subject: "S", text: "T", html: "H" }));
                await adapter.sendPasswordResetEmail(createMail());
                await adapter.sendVerificationEmail(createMail());
                expect(calls.length).toBe(3);
                calls.forEach((call, index) => {
                    expect(headerOf(call, "api-key")).withContext(`call ${index}`).toBe("key-13");
                });
            });
        });

        it("fromName and fromEmail make the sender in plain mode and no sender in template mode", async () => {
            for (const send of SENDS) {
                const adapter = makeAdapterFor(send, { fromName: "Name 14", fromEmail: "from-14@example.test" });
                await send.run(adapter, createMail());
                const request = lastRequest();
                if (send.mode === "plain") {
                    expect(request.sender).withContext(send.label).toEqual({ name: "Name 14", email: "from-14@example.test" });
                } else {
                    expect("sender" in request).withContext(send.label).toBe(false);
                }
            }
        });

        it("a user without language gets the default language entry", async () => {
            const translation = { default: "fr", locale: "locale" };
            const users = {
                "user without the language field": createUser({ locale: undefined }),
                "user with an empty language": createUser({ locale: "" }),
                "no user at all": undefined
            };
            for (const flow of FLOWS) {
                for (const [label, user] of Object.entries(users)) {
                    const template = await requestForLanguage(flow, "template", { translation, user });
                    expect(template.templateId).withContext(`${flow.method} template, ${label}`).toBe(202);
                    const plain = await requestForLanguage(flow, "plain", { translation, user });
                    expect(plain).withContext(`${flow.method} plain, ${label}`).toEqual(jasmine.objectContaining({
                        subject: "FR subject", textContent: "FR text", htmlContent: "FR html"
                    }));
                }
                // no translation.locale option: the user's own language field is not read
                const noLocaleOption = await requestForLanguage(flow, "template", {
                    translation: { default: "fr" }, user: createUser({ locale: "en" })
                });
                expect(noLocaleOption.templateId).withContext(`${flow.method} without translation.locale`).toBe(202);
            }
        });

        it("the user field named by translation locale picks the language entry", async () => {
            for (const flow of FLOWS) {
                const translation = { default: "en", locale: "lang" };
                const user = createUser({ lang: "fr", locale: "en" });
                const template = await requestForLanguage(flow, "template", { translation, user });
                expect(template.templateId).withContext(`${flow.method} template`).toBe(202);
                const plain = await requestForLanguage(flow, "plain", { translation, user });
                expect(plain).withContext(`${flow.method} plain`).toEqual(jasmine.objectContaining({
                    subject: "FR subject", textContent: "FR text", htmlContent: "FR html"
                }));
            }
        });

        it("a language without entry falls back to the default for template subject text and html", async () => {
            for (const flow of FLOWS) {
                const user = createUser({ locale: "de" });
                const template = await requestForLanguage(flow, "template", { user });
                expect(template.templateId).withContext(`${flow.method} template de`).toBe(101);
                const plain = await requestForLanguage(flow, "plain", { user });
                expect(plain).withContext(`${flow.method} plain de`).toEqual(jasmine.objectContaining({
                    subject: "EN subject", textContent: "EN text", htmlContent: "EN html"
                }));

                // fr has a subject only: text and html fall back on their own, subject does not
                const partial = await requestForLanguage(flow, "plain", {
                    user: createUser({ locale: "fr" }),
                    extra: {
                        [`${flow.prefix}TextPart`]: { en: "EN text" },
                        [`${flow.prefix}HtmlPart`]: { en: "EN html" }
                    }
                });
                expect(partial).withContext(`${flow.method} partial fr`).toEqual(jasmine.objectContaining({
                    subject: "FR subject", textContent: "EN text", htmlContent: "EN html"
                }));

                // fr has no template id
                const noFrTemplate = await requestForLanguage(flow, "template", {
                    user: createUser({ locale: "fr" }),
                    extra: { [`${flow.prefix}TemplateId`]: { en: 101 } }
                });
                expect(noFrTemplate.templateId).withContext(`${flow.method} template without fr`).toBe(101);
            }
        });

        it("passwordResetTemplateId sends the template shape", async () => {
            await expectTemplateShape(FLOWS[0], { en: 11 }, 11);
        });

        it("verificationEmailTemplateId sends the template shape", async () => {
            await expectTemplateShape(FLOWS[1], { en: 22 }, 22);
        });

        it("password reset subject text and html send the plain shape", async () => {
            await expectPlainShape(FLOWS[0], "Reset subj", "Reset text", "<p>Reset html</p>");
        });

        it("verification subject text and html send the plain shape", async () => {
            await expectPlainShape(FLOWS[1], "Verify subj", "Verify text", "<p>Verify html</p>");
        });

        it("hostUrl is params hostUrl in template mode", async () => {
            for (const flow of FLOWS) {
                const adapter = sinBlueFor({ [`${flow.prefix}TemplateId`]: { en: 5 }, hostUrl: "https://host-22.test" });
                await adapter[flow.method](createMail());
                expect(lastRequest().params.hostUrl).withContext(flow.method).toBe("https://host-22.test");
            }
        });

        it("hostUrl replaces the placeholder in plain mode", async () => {
            const text = (tag) => `${tag} {{ params.hostUrl }}`;
            const adapter = sinBlueFor({
                hostUrl: "https://host-22.test",
                passwordResetSubject: { en: text("rs") }, passwordResetTextPart: { en: text("rt") }, passwordResetHtmlPart: { en: text("rh") },
                verificationEmailSubject: { en: text("vs") }, verificationEmailTextPart: { en: text("vt") }, verificationEmailHtmlPart: { en: text("vh") }
            });
            await adapter.sendPasswordResetEmail(createMail());
            expect(lastRequest()).toEqual(jasmine.objectContaining({
                subject: "rs https://host-22.test", textContent: "rt https://host-22.test", htmlContent: "rh https://host-22.test"
            }));
            await adapter.sendVerificationEmail(createMail());
            expect(lastRequest()).toEqual(jasmine.objectContaining({
                subject: "vs https://host-22.test", textContent: "vt https://host-22.test", htmlContent: "vh https://host-22.test"
            }));
            await adapter.sendMail(createMail({ subject: text("ms"), text: text("mt"), html: text("mh") }));
            expect(lastRequest()).toEqual(jasmine.objectContaining({
                subject: "ms https://host-22.test", textContent: "mt https://host-22.test", htmlContent: "mh https://host-22.test"
            }));
        });

        it("getIndividualOptions object or promise is merged for the per mail options", async () => {
            const individual = {
                fromName: "Indiv name",
                fromEmail: "indiv@example.test",
                passwordResetSubject: { en: "Indiv reset subj" },
                passwordResetTextPart: { en: "Indiv reset text" },
                passwordResetHtmlPart: { en: "Indiv reset html" },
                verificationEmailTemplateId: { en: 909 }
            };
            const variants = {
                "plain object": () => individual,
                "promise of an object": () => Promise.resolve(individual)
            };
            for (const [label, getIndividualOptions] of Object.entries(variants)) {
                const callback = jasmine.createSpy("getIndividualOptions").and.callFake(getIndividualOptions);
                const adapter = sinBlueFor({ getIndividualOptions: callback });

                const mailForSend = createMail({ subject: "S", text: "T", html: "H" });
                await adapter.sendMail(mailForSend);
                expect(callback).withContext(label).toHaveBeenCalledWith(mailForSend);
                expect(lastRequest().sender).withContext(`${label} sendMail`).toEqual({ name: "Indiv name", email: "indiv@example.test" });

                await adapter.sendPasswordResetEmail(createMail());
                expect(lastRequest()).withContext(`${label} reset`).toEqual({
                    sender: { name: "Indiv name", email: "indiv@example.test" },
                    to: [{ email: "user@example.test" }],
                    subject: "Indiv reset subj",
                    textContent: "Indiv reset text",
                    htmlContent: "Indiv reset html"
                });

                await adapter.sendVerificationEmail(createMail());
                const verification = lastRequest();
                expect(verification.templateId).withContext(`${label} verification`).toBe(909);
                expect("sender" in verification).withContext(`${label} verification sender`).toBe(false);
            }
        });

        it("every placeholder is replaced in subject text and html in plain mode", async () => {
            const placeholders = (tag) => [
                tag,
                "{{ params.email }}", "{{ params.appName }}", "{{ params.link }}",
                "{{ params.linkShort }}", "{{ params.username }}", "{{ params.hostUrl }}"
            ].join("|");
            const adapter = sinBlueFor({});
            const user = createUser({ username: "uname-24" });

            await adapter.sendMail(createMail({
                to: "to-24@example.test", user, appName: "App 24", link: "https://example.com/p?x=1",
                subject: placeholders("S"), text: placeholders("T"), html: placeholders("H")
            }));
            const expected = (tag, shortLink, link) => `${tag}|to-24@example.test|App 24|${link}|${shortLink}|uname-24|https://host.example.test`;
            expect(lastRequest()).toEqual(jasmine.objectContaining({
                subject: expected("S", "example.com/p?x=1", "https://example.com/p?x=1"),
                textContent: expected("T", "example.com/p?x=1", "https://example.com/p?x=1"),
                htmlContent: expected("H", "example.com/p?x=1", "https://example.com/p?x=1")
            }));

            await adapter.sendMail(createMail({
                to: "to-24@example.test", user, appName: "App 24", link: "http://example.org/q",
                subject: placeholders("S"), text: placeholders("T"), html: placeholders("H")
            }));
            expect(lastRequest()).toEqual(jasmine.objectContaining({
                subject: expected("S", "example.org/q", "http://example.org/q"),
                textContent: expected("T", "example.org/q", "http://example.org/q"),
                htmlContent: expected("H", "example.org/q", "http://example.org/q")
            }));
        });

        it("the link flows replace email appName link linkShort and hostUrl in plain mode", async () => {
            const placeholders = (tag) => [
                tag, "{{ params.email }}", "{{ params.appName }}", "{{ params.link }}", "{{ params.linkShort }}", "{{ params.hostUrl }}"
            ].join("|");
            const expected = (tag) => `${tag}|user@example.test|Test App|https://example.test/reset?token=abc|example.test/reset?token=abc|https://host.example.test`;
            const adapter = sinBlueFor({
                passwordResetSubject: { en: placeholders("rs") }, passwordResetTextPart: { en: placeholders("rt") }, passwordResetHtmlPart: { en: placeholders("rh") },
                verificationEmailSubject: { en: placeholders("vs") }, verificationEmailTextPart: { en: placeholders("vt") }, verificationEmailHtmlPart: { en: placeholders("vh") }
            });
            await adapter.sendPasswordResetEmail(createMail());
            expect(lastRequest()).toEqual(jasmine.objectContaining({
                subject: expected("rs"), textContent: expected("rt"), htmlContent: expected("rh")
            }));
            await adapter.sendVerificationEmail(createMail());
            expect(lastRequest()).toEqual(jasmine.objectContaining({
                subject: expected("vs"), textContent: expected("vt"), htmlContent: expected("vh")
            }));
        });
    });

    describe("require of version 6 works", () => {
        // the typeof alone would pass with the SDK 3 code too: the send through the real SDK is the real check
        it("require of the SDK gives BrevoClient and the adapter sends through it on this node", async () => {
            expect(typeof require("@getbrevo/brevo").BrevoClient).toBe("function");

            // run with the Node that runs this test
            const child = spawnSync(process.execPath, ["-e", 'if (typeof require("@getbrevo/brevo").BrevoClient !== "function") process.exit(1)'], {
                cwd: ROOT,
                timeout: CHILD_TIMEOUT_MS
            });
            expect(child.status).withContext(`node ${process.version}`).toBe(0);

            await withRealSdkAndFakeFetch(async (factory, calls) => {
                const adapter = factory(createOptions({ apiKey: "key-27" }));
                const reply = await adapter.sendMail(createMail({ subject: "S", text: "T", html: "H" }));
                expect(calls.length).toBe(1);
                expect(reply).toEqual(jasmine.objectContaining({ messageId: "<fetch@test>" }));
            });
        }, CHILD_TIMEOUT_MS);
    });

    // --- helpers that need the current fake ---------------------------------------------------------------

    function sinBlueAdapterIsBuiltFromTheFake() {
        sendinBlueAdapter(createOptions());
        expect(fake.clients.length).toBe(1);
        expect(fake.clients[0] instanceof fake.sdk.BrevoClient).toBe(true);
    }

    function sinBlueFor(overrides) {
        return sendinBlueAdapter(createOptions(overrides));
    }

    // Entries per language for one flow: en and fr (ids 101 and 202 for templates).
    async function requestForLanguage(flow, mode, { translation, user, extra = {} } = {}) {
        const overrides = {
            translation: translation || { default: "en", locale: "locale" },
            [`${flow.prefix}Subject`]: { en: "EN subject", fr: "FR subject" },
            [`${flow.prefix}TextPart`]: { en: "EN text", fr: "FR text" },
            [`${flow.prefix}HtmlPart`]: { en: "EN html", fr: "FR html" },
            ...(mode === "template" ? { [`${flow.prefix}TemplateId`]: { en: 101, fr: 202 } } : {}),
            ...extra
        };
        const adapter = sinBlueFor(overrides);
        await adapter[flow.method](createMail({ user }));
        return lastRequest();
    }

    async function expectTemplateShape(flow, templateIds, templateId) {
        const adapter = sinBlueFor({ [`${flow.prefix}TemplateId`]: templateIds });
        await adapter[flow.method](createMail());
        expect(lastRequest()).toEqual({
            to: [{ email: "user@example.test", name: "Fred" }],
            templateId,
            params: {
                appName: "Test App",
                link: "https://example.test/reset?token=abc",
                linkShort: "example.test/reset?token=abc",
                username: "testuser",
                hostUrl: "https://host.example.test"
            }
        });
    }

    async function expectPlainShape(flow, subject, textContent, htmlContent) {
        const adapter = sinBlueFor({});
        await adapter[flow.method](createMail());
        expect(lastRequest()).toEqual({
            sender: { name: "Test Sender", email: "sender@example.test" },
            to: [{ email: "user@example.test" }],
            subject,
            textContent,
            htmlContent
        });
    }
});
