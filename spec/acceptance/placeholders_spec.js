"use strict";

/**
 * @module Placeholders in plain/html emails
 * @description index.js is loaded fresh with a fake
 * "@getbrevo/brevo" that exports only { BrevoClient }.
 * Every assertion is on the request given to sendTransacEmail, or on the
 * calls of the getIndividualOptions callback the test itself gives to the factory.
 */
const Module = require("module");

const INDEX = require.resolve("../../index.js");
const SDK_NAME = "@getbrevo/brevo";

const PLACEHOLDER_KEYS = ["email", "appName", "link", "linkShort", "username", "hostUrl"];
const placeholder = key => `{{ params.${key} }}`;

/** The fake SDK: exports only { BrevoClient }; every instance has its own spy. */
const createFakeSdk = () => {
    const fake = { clients: [] };
    class BrevoClient {
        constructor() {
            this.transactionalEmails = {
                sendTransacEmail: jasmine.createSpy("sendTransacEmail").and.callFake(() => Promise.resolve({ messageId: "<id@test>" }))
            };
            fake.clients.push(this);
        }
    }
    fake.sdk = { BrevoClient };
    return fake;
};

/** Load index.js fresh, with the fake SDK for its one require, then restore require and the cache. */
const loadIndexWithFake = fake => {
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

const DEFAULT_OPTIONS = {
    apiKey: "test-key",
    fromName: "Test Sender",
    fromEmail: "sender@test.com",
    hostUrl: "https://host.test",
    translation: { default: "en", locale: "locale" },
    passwordResetSubject: { en: "Reset" },
    passwordResetTextPart: { en: "Reset text" },
    passwordResetHtmlPart: { en: "Reset html" },
    verificationEmailSubject: { en: "Verify" },
    verificationEmailTextPart: { en: "Verify text" },
    verificationEmailHtmlPart: { en: "Verify html" }
};

const TEMPLATE_OPTIONS = {
    passwordResetTemplateId: { en: 7 },
    verificationEmailTemplateId: { en: 5 }
};

/** A fresh adapter on a fresh fake SDK. `sent()` lists the requests given to sendTransacEmail. */
const build = (overrides = {}) => {
    const fake = createFakeSdk();
    const sendinBlueAdapter = loadIndexWithFake(fake);
    const adapter = sendinBlueAdapter({ ...DEFAULT_OPTIONS, ...overrides });
    const sent = () => fake.clients[0].transactionalEmails.sendTransacEmail.calls.allArgs().map(args => args[0]);
    const last = () => sent().pop() || {};
    return { adapter, sent, last };
};

/** Same shape as createMockUser of spec/sendinblue_adapter_spec.js. */
const createMockUser = (props = {}) => {
    const defaults = { email: "user@test.com", username: "testuser", firstName: "Test", locale: "en" };
    const user = { ...defaults, ...props };
    user.get = jasmine.createSpy("get").and.callFake(key => user[key]);
    return user;
};

/** Same shape as createMail of spec/sendinblue_adapter_spec.js. */
const createMail = (overrides = {}) => ({
    user: createMockUser(),
    appName: "Test App",
    link: "https://test.com/reset",
    to: "user@test.com",
    ...overrides
});

const LINK = "https://test.com/reset";
const LINK_TWICE = `${placeholder("link")} and again ${placeholder("link")}`;
const LINK_TWICE_EXPECTED = `${LINK} and again ${LINK}`;

describe("placeholders in plain/html emails", () => {
    describe("every occurrence of each placeholder is replaced", () => {
        it("sendMail replaces every link in the subject the text and the html", async () => {
            const { adapter, sent, last } = build();
            await adapter.sendMail(createMail({
                subject: `Subject: ${LINK_TWICE}`,
                text: `Text: ${LINK_TWICE}`,
                html: `<a href="${placeholder("link")}">${placeholder("link")}</a>`
            }));
            expect(sent().length).toBe(1);
            expect(last().subject).toBe(`Subject: ${LINK_TWICE_EXPECTED}`);
            expect(last().textContent).toBe(`Text: ${LINK_TWICE_EXPECTED}`);
            expect(last().htmlContent).toBe(`<a href="${LINK}">${LINK}</a>`);
        });

        it("sendMail replaces every occurrence of each of the six placeholders", async () => {
            const { adapter, last } = build();
            const values = {
                email: "user@test.com",
                appName: "Test App",
                link: LINK,
                linkShort: "test.com/reset",
                username: "testuser",
                hostUrl: "https://host.test"
            };
            for (const key of PLACEHOLDER_KEYS) {
                const body = `<${placeholder(key)}|${placeholder(key)}>`;
                await adapter.sendMail(createMail({ subject: body, text: body, html: body }));
                const expected = `<${values[key]}|${values[key]}>`;
                expect(last().subject).withContext(`subject, ${key}`).toBe(expected);
                expect(last().textContent).withContext(`text, ${key}`).toBe(expected);
                expect(last().htmlContent).withContext(`html, ${key}`).toBe(expected);
            }

            // all six, each twice, in one text
            const all = PLACEHOLDER_KEYS.map(key => `${placeholder(key)}|${placeholder(key)}`).join(" ");
            const allExpected = PLACEHOLDER_KEYS.map(key => `${values[key]}|${values[key]}`).join(" ");
            await adapter.sendMail(createMail({ subject: all, text: all, html: all }));
            expect(last().subject).toBe(allExpected);
            expect(last().textContent).toBe(allExpected);
            expect(last().htmlContent).toBe(allExpected);
            expect(last().subject).not.toContain("{{ params.");
            expect(last().textContent).not.toContain("{{ params.");
            expect(last().htmlContent).not.toContain("{{ params.");
        });

        it("link emails replace every link on the plain/html path", async () => {
            const { adapter, sent, last } = build({
                passwordResetSubject: { en: `Reset: ${LINK_TWICE}` },
                passwordResetTextPart: { en: `Reset text: ${LINK_TWICE}` },
                passwordResetHtmlPart: { en: `<a href="${placeholder("link")}">${placeholder("link")}</a>` },
                verificationEmailSubject: { en: `Verify: ${LINK_TWICE}` },
                verificationEmailTextPart: { en: `Verify text: ${LINK_TWICE}` },
                verificationEmailHtmlPart: { en: `<p>${placeholder("link")}</p><a href="${placeholder("link")}">go</a>` }
            });

            await adapter.sendPasswordResetEmail(createMail());
            expect(sent().length).toBe(1);
            expect(last().subject).toBe(`Reset: ${LINK_TWICE_EXPECTED}`);
            expect(last().textContent).toBe(`Reset text: ${LINK_TWICE_EXPECTED}`);
            expect(last().htmlContent).toBe(`<a href="${LINK}">${LINK}</a>`);

            await adapter.sendVerificationEmail(createMail());
            expect(sent().length).toBe(2);
            expect(last().subject).toBe(`Verify: ${LINK_TWICE_EXPECTED}`);
            expect(last().textContent).toBe(`Verify text: ${LINK_TWICE_EXPECTED}`);
            expect(last().htmlContent).toBe(`<p>${LINK}</p><a href="${LINK}">go</a>`);
        });
    });

    describe("{{ params.username }} on the plain/html path", () => {
        it("verification email fills in the username in the subject the text and the html", async () => {
            const { adapter, sent, last } = build({
                verificationEmailSubject: { en: `Hi ${placeholder("username")}` },
                verificationEmailTextPart: { en: `Hello ${placeholder("username")}, verify: ${placeholder("link")}` },
                verificationEmailHtmlPart: { en: `<p>Hello ${placeholder("username")}</p>` }
            });
            await adapter.sendVerificationEmail(createMail({ user: createMockUser({ username: "testuser" }) }));
            expect(sent().length).toBe(1);
            expect(last().subject).toBe("Hi testuser");
            expect(last().textContent).toBe(`Hello testuser, verify: ${LINK}`);
            expect(last().htmlContent).toBe("<p>Hello testuser</p>");
        });

        it("password reset email fills in the username in the subject the text and the html", async () => {
            const { adapter, sent, last } = build({
                passwordResetSubject: { en: `Hi ${placeholder("username")}` },
                passwordResetTextPart: { en: `Hello ${placeholder("username")}, reset: ${placeholder("link")}` },
                passwordResetHtmlPart: { en: `<p>Hello ${placeholder("username")}</p>` }
            });
            await adapter.sendPasswordResetEmail(createMail({ user: createMockUser({ username: "testuser" }) }));
            expect(sent().length).toBe(1);
            expect(last().subject).toBe("Hi testuser");
            expect(last().textContent).toBe(`Hello testuser, reset: ${LINK}`);
            expect(last().htmlContent).toBe("<p>Hello testuser</p>");
        });
    });

    describe("getIndividualOptions is called once per email", () => {
        it("link emails call getIndividualOptions once on the plain/html and the template paths", async () => {
            const cases = [
                { path: "plain/html", overrides: {} },
                { path: "template", overrides: TEMPLATE_OPTIONS }
            ];
            for (const { path, overrides } of cases) {
                for (const name of ["sendVerificationEmail", "sendPasswordResetEmail"]) {
                    const getIndividualOptions = jasmine.createSpy("getIndividualOptions").and.returnValue({});
                    const { adapter, sent } = build({ ...overrides, getIndividualOptions });
                    await adapter[name](createMail());
                    expect(sent().length).withContext(`${name}, ${path}: one request`).toBe(1);
                    expect(getIndividualOptions.calls.count()).withContext(`${name}, ${path}: calls`).toBe(1);
                }
            }
        });

        it("each send function calls getIndividualOptions once with the mail Parse Server passed", async () => {
            const cases = [
                { name: "sendMail", path: "plain/html", overrides: {}, extra: { subject: "S", text: "T", html: "H" } },
                { name: "sendVerificationEmail", path: "plain/html", overrides: {}, extra: {} },
                { name: "sendPasswordResetEmail", path: "plain/html", overrides: {}, extra: {} },
                { name: "sendVerificationEmail", path: "template", overrides: TEMPLATE_OPTIONS, extra: {} },
                { name: "sendPasswordResetEmail", path: "template", overrides: TEMPLATE_OPTIONS, extra: {} }
            ];
            for (const { name, path, overrides, extra } of cases) {
                const getIndividualOptions = jasmine.createSpy("getIndividualOptions").and.returnValue({});
                const { adapter } = build({ ...overrides, getIndividualOptions });
                const mail = createMail(extra);
                const user = mail.user;
                await adapter[name](mail);
                const context = `${name}, ${path}`;
                expect(getIndividualOptions.calls.count()).withContext(`${context}: calls`).toBe(1);
                const args = getIndividualOptions.calls.argsFor(0);
                expect(args.length).withContext(`${context}: arguments`).toBe(1);
                expect(args[0]).withContext(`${context}: the mail object`).toBe(mail);
                expect(args[0] && args[0].user).withContext(`${context}: the user`).toBe(user);
            }
        });

        it("plain/html link emails take the sender from the single getIndividualOptions call", async () => {
            for (const name of ["sendVerificationEmail", "sendPasswordResetEmail"]) {
                const getIndividualOptions = jasmine.createSpy("getIndividualOptions").and.callFake(
                    mail => (mail.user ? { fromName: "Custom Sender", fromEmail: "custom@test.com" } : {})
                );
                const { adapter, sent, last } = build({ getIndividualOptions });
                await adapter[name](createMail());
                expect(sent().length).withContext(`${name}: one request`).toBe(1);
                expect(last().sender).withContext(`${name}: sender`).toEqual({ name: "Custom Sender", email: "custom@test.com" });
                expect(getIndividualOptions.calls.count()).withContext(`${name}: calls`).toBe(1);
            }
        });
    });

    describe("a String.replace pattern in a value is inserted as it is", () => {
        it("a dollar ampersand in a value is sent unchanged in the subject the text and the html", async () => {
            const link = "https://test.com/r?a=1$&b=2";
            const linkShort = "test.com/r?a=1$&b=2";
            const { adapter, sent, last } = build({
                verificationEmailSubject: { en: `Open ${placeholder("link")} now` },
                verificationEmailTextPart: { en: `Go ${placeholder("link")} (${placeholder("linkShort")})` },
                verificationEmailHtmlPart: { en: `<a href="${placeholder("link")}">${placeholder("linkShort")}</a>` }
            });

            await adapter.sendMail(createMail({
                link,
                appName: "Fish $& Chips",
                subject: `${placeholder("appName")}: ${placeholder("link")}`,
                text: `Go ${placeholder("link")} (${placeholder("linkShort")})`,
                html: `<a href="${placeholder("link")}">${placeholder("linkShort")}</a> ${placeholder("appName")}`
            }));
            expect(last().subject).toBe(`Fish $& Chips: ${link}`);
            expect(last().textContent).toBe(`Go ${link} (${linkShort})`);
            expect(last().htmlContent).toBe(`<a href="${link}">${linkShort}</a> Fish $& Chips`);

            await adapter.sendVerificationEmail(createMail({ link }));
            expect(sent().length).toBe(2);
            expect(last().subject).toBe(`Open ${link} now`);
            expect(last().textContent).toBe(`Go ${link} (${linkShort})`);
            expect(last().htmlContent).toBe(`<a href="${link}">${linkShort}</a>`);
        });

        it("the other String.replace patterns in a value are sent unchanged", async () => {
            const { adapter, last } = build();
            for (const pattern of ["$$", "$`", "$'", "$1"]) {
                const link = `https://test.com/r?x=${pattern}y`;
                await adapter.sendMail(createMail({
                    link,
                    subject: `Pre ${placeholder("link")} Post`,
                    text: `[${placeholder("link")}]`,
                    html: `<a href="${placeholder("link")}">${placeholder("link")}</a>`
                }));
                expect(last().subject).withContext(`subject, ${pattern}`).toBe(`Pre ${link} Post`);
                expect(last().textContent).withContext(`text, ${pattern}`).toBe(`[${link}]`);
                expect(last().htmlContent).withContext(`html, ${pattern}`).toBe(`<a href="${link}">${link}</a>`);
            }
        });
    });
});
