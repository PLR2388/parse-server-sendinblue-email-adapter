/**
 * @module Unit tests for SendinBlue adapter
 * @description Tests the adapter with the real @getbrevo/brevo SDK (Jasmine). The only fake is globalThis.fetch: it
 * records each request the SDK sends and is put back after each test. No network access.
 * The adapter builds one real BrevoClient per factory call and sends through its transactionalEmails resource, so each
 * send reaches the fake as one POST to the transactional email endpoint.
 */

const ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const INDEX = require.resolve("../index.js");
const SDK = require.resolve("@getbrevo/brevo");

describe("SendinBlue adapter unit tests", () => {
    let requests; // the requests the fake fetch got: { url, method, headers, body }
    let reply; // what the fake fetch answers: { status, body }
    let originalFetch;
    let sendinBlueAdapter;

    const fakeFetch = async (input, init) => {
        const text = init && init.body !== undefined ? init.body : await input.clone?.().text();
        requests.push({
            url: String(input.url || input),
            method: ((init && init.method) || input.method || "GET").toUpperCase(),
            headers: new Headers((init && init.headers) || input.headers),
            body: text ? JSON.parse(text) : null
        });
        return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "content-type": "application/json" } });
    };

    /** The single request of a send: one POST to the transactional email endpoint with the api key. */
    const expectOnePost = () => {
        expect(requests.length).toBe(1);
        expect(requests[0].url).toBe(ENDPOINT);
        expect(requests[0].method).toBe("POST");
        expect(requests[0].headers.get("api-key")).toBe("test-api-key");
    };

    beforeEach(() => {
        requests = [];
        reply = { status: 201, body: { messageId: "<unit@test>" } };
        originalFetch = globalThis.fetch;
        globalThis.fetch = fakeFetch;
        // load the SDK and the adapter after the fake is in place, so nothing keeps the real fetch
        delete require.cache[SDK];
        delete require.cache[INDEX];
        sendinBlueAdapter = require(INDEX);
    });

    afterEach(() => {
        globalThis.fetch = originalFetch;
        delete require.cache[SDK];
        delete require.cache[INDEX];
    });

    /**
     * Bad settings - Basic options
     */
    describe("Bad settings - Basic options", () => {
        let options;

        beforeEach(() => {
            options = {
                apiKey: "test-api-key",
                fromName: "Test Sender",
                fromEmail: "sender@test.com",
                translation: {
                    default: "en"
                },
                passwordResetTemplateId: {
                    en: 1
                },
                verificationEmailTemplateId: {
                    en: 1
                }
            };
        });

        const expectBadConfig = (testOptions, expectedError) => {
            expect(() => sendinBlueAdapter(testOptions)).toThrowError(expectedError);
        };

        it("No options", () => {
            expectBadConfig(null, "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.");
        });

        it("No apiKey", () => {
            const opts = { ...options };
            delete opts.apiKey;
            expectBadConfig(opts, "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.");
        });

        it("No sender name", () => {
            const opts = { ...options };
            delete opts.fromName;
            expectBadConfig(opts, "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.");
        });

        it("No sender email", () => {
            const opts = { ...options };
            delete opts.fromEmail;
            expectBadConfig(opts, "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.");
        });

        it("No translation options", () => {
            const opts = { ...options };
            delete opts.translation;
            expectBadConfig(opts, "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.");
        });

        it("No translation default options", () => {
            const opts = { ...options };
            delete opts.translation.default;
            expectBadConfig(opts, "SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.");
        });
    });

    /**
     * Bad settings - Reset password
     */
    describe("Bad settings - Reset password", () => {
        let baseOptions;

        beforeEach(() => {
            baseOptions = {
                apiKey: "test-api-key",
                fromName: "Test Sender",
                fromEmail: "sender@test.com",
                translation: {
                    default: "en"
                },
                passwordResetSubject: {
                    en: "Reset My Password on {{ params.appName }}"
                },
                passwordResetTextPart: {
                    en: "Hello,\n\nYou requested to reset your password for {{ params.appName }}.\n\nPlease, click here to set a new password: {{ params.link }}"
                },
                passwordResetHtmlPart: {
                    en: "Hi,<p>You requested to reset your password for <b>{{ params.appName }}</b>.</p><p>Please, click <a href=\"{{ params.link }}\">here</a> to set a new password.</p>"
                },
                verificationEmailTemplateId: {
                    en: 1
                }
            };
        });

        it("No template id, no subject", () => {
            const opts = { ...baseOptions };
            delete opts.passwordResetSubject;
            expect(() => sendinBlueAdapter(opts)).toThrowError("If passwordResetTemplateId is not set, you have to define passwordResetSubject, passwordResetTextPart and passwordResetHtmlPart.");
        });

        it("No template id, no text", () => {
            const opts = { ...baseOptions };
            delete opts.passwordResetTextPart;
            expect(() => sendinBlueAdapter(opts)).toThrowError("If passwordResetTemplateId is not set, you have to define passwordResetSubject, passwordResetTextPart and passwordResetHtmlPart.");
        });

        it("No template id, no html", () => {
            const opts = { ...baseOptions };
            delete opts.passwordResetHtmlPart;
            expect(() => sendinBlueAdapter(opts)).toThrowError("If passwordResetTemplateId is not set, you have to define passwordResetSubject, passwordResetTextPart and passwordResetHtmlPart.");
        });
    });

    /**
     * Bad settings - Verification
     */
    describe("Bad settings - Verification", () => {
        let baseOptions;

        beforeEach(() => {
            baseOptions = {
                apiKey: "test-api-key",
                fromName: "Test Sender",
                fromEmail: "sender@test.com",
                translation: {
                    default: "en"
                },
                passwordResetTemplateId: {
                    en: 1
                },
                verificationEmailSubject: {
                    en: "Verify your email on {{ params.appName }}"
                },
                verificationEmailTextPart: {
                    en: "Hi,\n\nYou are being asked to confirm the e-mail address {{ params.email }} with {{ params.appName }}\n\nClick here to confirm it: {{ params.link }}"
                },
                verificationEmailHtmlPart: {
                    en: "Hi,<p>You are being asked to confirm the e-mail address {{ params.email }} with <b>{{ params.appName }}</b></p><p>Click <a href=\"{{ params.link }}\">here</a> to confirm it.</p>"
                }
            };
        });

        it("No template id, no subject", () => {
            const opts = { ...baseOptions };
            delete opts.verificationEmailSubject;
            expect(() => sendinBlueAdapter(opts)).toThrowError("If verificationEmailTemplateId is not set, you have to define verificationEmailSubject, verificationEmailTextPart and verificationEmailHtmlPart.");
        });

        it("No template id, no text", () => {
            const opts = { ...baseOptions };
            delete opts.verificationEmailTextPart;
            expect(() => sendinBlueAdapter(opts)).toThrowError("If verificationEmailTemplateId is not set, you have to define verificationEmailSubject, verificationEmailTextPart and verificationEmailHtmlPart.");
        });

        it("No template id, no html", () => {
            const opts = { ...baseOptions };
            delete opts.verificationEmailHtmlPart;
            expect(() => sendinBlueAdapter(opts)).toThrowError("If verificationEmailTemplateId is not set, you have to define verificationEmailSubject, verificationEmailTextPart and verificationEmailHtmlPart.");
        });
    });

    /**
     * Helper to create a valid adapter instance
     * IMPORTANT: Does not include template IDs by default so tests can choose template vs plain/html
     */
    const createAdapter = (overrides = {}) => {
        const defaultOptions = {
            apiKey: "test-api-key",
            fromName: "Test Sender",
            fromEmail: "sender@test.com",
            translation: {
                default: "en",
                locale: "locale"
            },
            // Provide minimal required plain/html options so adapter constructor passes
            // Tests can override with templates or different plain/html options
            passwordResetSubject: { en: "Reset" },
            passwordResetTextPart: { en: "Reset text" },
            passwordResetHtmlPart: { en: "Reset html" },
            verificationEmailSubject: { en: "Verify" },
            verificationEmailTextPart: { en: "Verify text" },
            verificationEmailHtmlPart: { en: "Verify html" }
        };
        return sendinBlueAdapter({ ...defaultOptions, ...overrides });
    };

    /**
     * Helper to create a mock user object with .get method
     */
    const createMockUser = (props = {}) => {
        const defaults = {
            email: "user@test.com",
            username: "testuser",
            firstName: "Test",
            locale: "en"
        };
        const user = { ...defaults, ...props };
        user.get = jasmine.createSpy("get").and.callFake((key) => user[key]);
        return user;
    };

    /**
     * Helper to create a mock mail object
     */
    const createMail = (overrides = {}) => {
        const user = createMockUser();
        return {
            user,
            appName: "Test App",
            link: "https://test.com/reset",
            to: "user@test.com",
            ...overrides
        };
    };

    /**
     * sendMail tests
     */
    describe("sendMail", () => {
        let adapter;

        beforeEach(() => {
            adapter = createAdapter();
        });

        it("sends email with replaced variables when user has no explicit locale", async () => {
            const mail = createMail({
                subject: "[Test] {{ params.appName }}",
                text: "Use your {{ params.email }} here for {{ params.appName }} : {{ params.link }}",
                html: "Use your {{ params.email }} <a href=\"{{ params.link }}\">here</a> for <b>{{ params.appName }}</b>"
            });

            await adapter.sendMail(mail);

            expectOnePost();

            // Verify the request was configured correctly
            const sentEmail = requests[0].body;
            expect(sentEmail.sender).toEqual({ name: "Test Sender", email: "sender@test.com" });
            expect(sentEmail.to).toEqual([{ email: "user@test.com" }]);
            expect(sentEmail.subject).toBe("[Test] Test App");
            expect(sentEmail.textContent).toBe("Use your user@test.com here for Test App : https://test.com/reset");
            expect(sentEmail.htmlContent).toBe("Use your user@test.com <a href=\"https://test.com/reset\">here</a> for <b>Test App</b>");
        });

        it("sends email with replaced variables when user is an explicit english user", async () => {
            const mail = createMail({
                user: createMockUser({ locale: "en" }),
                subject: "[Test] {{ params.appName }}",
                text: "Use your {{ params.email }} here for {{ params.appName }} : {{ params.link }}",
                html: "Use your {{ params.email }} <a href=\"{{ params.link }}\">here</a> for <b>{{ params.appName }}</b>"
            });

            await adapter.sendMail(mail);

            expectOnePost();
        });

        it("sends email with replaced variables when user is an explicit german user (falls back to default)", async () => {
            const mail = createMail({
                user: createMockUser({ locale: "de" }),
                subject: "[Test] {{ params.appName }}",
                text: "Use your {{ params.email }} here for {{ params.appName }} : {{ params.link }}",
                html: "Use your {{ params.email }} <a href=\"{{ params.link }}\">here</a> for <b>{{ params.appName }}</b>"
            });

            await adapter.sendMail(mail);

            expectOnePost();
        });

        it("sends email with replaced variables when user is an explicit french user (falls back to default)", async () => {
            const mail = createMail({
                user: createMockUser({ locale: "fr" }),
                subject: "[Test] {{ params.appName }}",
                text: "Use your {{ params.email }} here for {{ params.appName }} : {{ params.link }}",
                html: "Use your {{ params.email }} <a href=\"{{ params.link }}\">here</a> for <b>{{ params.appName }}</b>"
            });

            await adapter.sendMail(mail);

            expectOnePost();
        });

        it("handles mail object without user.get method gracefully", async () => {
            const mail = {
                appName: "Test App",
                link: "https://test.com/reset",
                to: "user@test.com",
                subject: "[Test] {{ params.appName }}",
                text: "Use your {{ params.email }} here for {{ params.appName }} : {{ params.link }}",
                html: "Use your {{ params.email }} <a href=\"{{ params.link }}\">here</a> for <b>{{ params.appName }}</b>"
            };

            await adapter.sendMail(mail);

            expectOnePost();
            const sentEmail = requests[0].body;
            expect(sentEmail.subject).toBe("[Test] Test App");
            expect(sentEmail.textContent).toBe("Use your user@test.com here for Test App : https://test.com/reset");
        });

        it("handles mail object with user but without get method", async () => {
            const mail = {
                user: { email: "user@test.com", username: "testuser" }, // plain object, no .get method
                appName: "Test App",
                link: "https://test.com/reset",
                to: "user@test.com",
                subject: "[Test] {{ params.appName }}",
                text: "Use your {{ params.email }} here for {{ params.appName }} : {{ params.link }}",
                html: "Use your {{ params.email }} <a href=\"{{ params.link }}\">here</a> for <b>{{ params.appName }}</b>"
            };

            await adapter.sendMail(mail);

            expectOnePost();
        });
    });

    /**
     * sendVerificationEmail tests
     */
    describe("sendVerificationEmail", () => {
        let adapter;

        const createVerificationMail = (userOverrides = {}) => ({
            user: createMockUser(userOverrides),
            appName: "Test App",
            link: "https://test.com/verify"
        });

        describe("Use template", () => {
            beforeEach(() => {
                adapter = createAdapter({
                    verificationEmailTemplateId: {
                        en: 100,
                        fr: 200
                    },
                    passwordResetSubject: { en: "Reset" }, // minimal required for plain fallback
                    passwordResetTextPart: { en: "Reset text" },
                    passwordResetHtmlPart: { en: "Reset html" },
                    verificationEmailSubject: { en: "Verify" },
                    verificationEmailTextPart: { en: "Verify text" },
                    verificationEmailHtmlPart: { en: "Verify html" }
                });
            });

            it("sends verification email using template for user with no explicit locale", async () => {
                const mail = createVerificationMail();
                await adapter.sendVerificationEmail(mail);

                expectOnePost();

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(100); // default locale 'en'
                expect(sentEmail.to[0].email).toBe("user@test.com");
                expect(sentEmail.params).toEqual(jasmine.objectContaining({
                    appName: "Test App",
                    username: "testuser"
                }));
            });

            it("sends verification email using template for explicit english user", async () => {
                const mail = createVerificationMail({ locale: "en" });
                await adapter.sendVerificationEmail(mail);

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(100);
            });

            it("sends verification email using template for german user (falls back to default)", async () => {
                const mail = createVerificationMail({ locale: "de" });
                await adapter.sendVerificationEmail(mail);

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(100); // falls back to default 'en'
            });

            it("sends verification email using template for explicit french user", async () => {
                const mail = createVerificationMail({ locale: "fr" });
                await adapter.sendVerificationEmail(mail);

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(200); // french template
            });
        });

        describe("Use plain/html options", () => {
            beforeEach(() => {
                adapter = createAdapter({
                    // No template IDs - use plain/html
                    verificationEmailSubject: {
                        en: "Verify your email on {{ params.appName }}",
                        fr: "Vérifier votre adresse e-mail sur {{ params.appName }}"
                    },
                    verificationEmailTextPart: {
                        en: "Hi,\n\nYou are being asked to confirm the e-mail address {{ params.email }} with {{ params.appName }}\n\nClick here to confirm it: {{ params.link }}",
                        fr: "Bonjour,\n\nMerci de confirmer l'adresse e-mail {{ params.email }} avec {{ params.appName }}\n\nCliquez ici pour confirmer : {{ params.link }}"
                    },
                    verificationEmailHtmlPart: {
                        en: "Hi,<p>You are being asked to confirm the e-mail address {{ params.email }} with <b>{{ params.appName }}</b></p><p>Click <a href=\"{{ params.link }}\">here</a> to confirm it.</p>",
                        fr: "Bonjour,<p>Merci de confirmer l'adresse e-mail {{ params.email }} avec <b>{{ params.appName }}</b></p><p>Cliquez <a href=\"{{ params.link }}\">ici</a> pour confirmer.</p>"
                    },
                    // Required for password reset fallback
                    passwordResetSubject: { en: "Reset" },
                    passwordResetTextPart: { en: "Reset text" },
                    passwordResetHtmlPart: { en: "Reset html" }
                });
            });

            it("sends verification email using plain/html for user with no explicit locale", async () => {
                const mail = createVerificationMail();
                await adapter.sendVerificationEmail(mail);

                expectOnePost();
                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBeUndefined();
                expect(sentEmail.subject).toBe("Verify your email on Test App");
            });

            it("sends verification email using plain/html for explicit english user", async () => {
                const mail = createVerificationMail({ locale: "en" });
                await adapter.sendVerificationEmail(mail);

                expectOnePost();
            });

            it("sends verification email using plain/html for german user (falls back to default)", async () => {
                const mail = createVerificationMail({ locale: "de" });
                await adapter.sendVerificationEmail(mail);

                expectOnePost();
            });

            it("sends verification email using plain/html for explicit french user", async () => {
                const mail = createVerificationMail({ locale: "fr" });
                await adapter.sendVerificationEmail(mail);

                expectOnePost();
                const sentEmail = requests[0].body;
                expect(sentEmail.subject).toBe("Vérifier votre adresse e-mail sur Test App");
            });
        });
    });

    /**
     * sendPasswordResetEmail tests
     */
    describe("sendPasswordResetEmail", () => {
        let adapter;

        const createPasswordResetMail = (userOverrides = {}) => ({
            user: createMockUser(userOverrides),
            appName: "Test App",
            link: "https://test.com/reset"
        });

        describe("Use template", () => {
            beforeEach(() => {
                adapter = createAdapter({
                    passwordResetTemplateId: {
                        en: 300,
                        fr: 400
                    },
                    verificationEmailSubject: { en: "Verify" },
                    verificationEmailTextPart: { en: "Verify text" },
                    verificationEmailHtmlPart: { en: "Verify html" },
                    passwordResetSubject: { en: "Reset" },
                    passwordResetTextPart: { en: "Reset text" },
                    passwordResetHtmlPart: { en: "Reset html" }
                });
            });

            it("sends password reset email using template for user with no explicit locale", async () => {
                const mail = createPasswordResetMail();
                await adapter.sendPasswordResetEmail(mail);

                expectOnePost();

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(300); // default locale 'en'
                expect(sentEmail.to[0].email).toBe("user@test.com");
            });

            it("sends password reset email using template for explicit english user", async () => {
                const mail = createPasswordResetMail({ locale: "en" });
                await adapter.sendPasswordResetEmail(mail);

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(300);
            });

            it("sends password reset email using template for german user (falls back to default)", async () => {
                const mail = createPasswordResetMail({ locale: "de" });
                await adapter.sendPasswordResetEmail(mail);

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(300); // falls back to default 'en'
            });

            it("sends password reset email using template for explicit french user", async () => {
                const mail = createPasswordResetMail({ locale: "fr" });
                await adapter.sendPasswordResetEmail(mail);

                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBe(400); // french template
            });
        });

        describe("Use plain/html options", () => {
            beforeEach(() => {
                adapter = createAdapter({
                    // No template IDs - use plain/html
                    passwordResetSubject: {
                        en: "Reset My Password on {{ params.appName }}",
                        fr: "Réinitialiser mon mot de passe sur {{ params.appName }}"
                    },
                    passwordResetTextPart: {
                        en: "Hello,\n\nYou requested to reset your password for {{ params.appName }}.\n\nPlease, click here to set a new password: {{ params.link }}",
                        fr: "Bonjour,\n\nVous avez demandé la réinitialiser de votre mot de passe pour {{ params.appName }}.\n\nMerci de cliquer ici pour choisir un nouveau mot de passe : {{ params.link }}"
                    },
                    passwordResetHtmlPart: {
                        en: "Hi,<p>You requested to reset your password for <b>{{ params.appName }}</b>.</p><p>Please, click <a href=\"{{ params.link }}\">here</a> to set a new password.</p>",
                        fr: "Bonjour,<p>Vous avez demandé la réinitialiser de votre mot de passe pour <b>{{ params.appName }}</b>.</p><p>Merci de cliquer <a href=\"{{ params.link }}\">ici</a> pour choisir un nouveau mot de passe.</p>"
                    },
                    // Required for verification fallback
                    verificationEmailSubject: { en: "Verify" },
                    verificationEmailTextPart: { en: "Verify text" },
                    verificationEmailHtmlPart: { en: "Verify html" }
                });
            });

            it("sends password reset email using plain/html for user with no explicit locale", async () => {
                const mail = createPasswordResetMail();
                await adapter.sendPasswordResetEmail(mail);

                expectOnePost();
                const sentEmail = requests[0].body;
                expect(sentEmail.templateId).toBeUndefined();
                expect(sentEmail.subject).toBe("Reset My Password on Test App");
            });

            it("sends password reset email using plain/html for explicit english user", async () => {
                const mail = createPasswordResetMail({ locale: "en" });
                await adapter.sendPasswordResetEmail(mail);

                expectOnePost();
            });

            it("sends password reset email using plain/html for german user (falls back to default)", async () => {
                const mail = createPasswordResetMail({ locale: "de" });
                await adapter.sendPasswordResetEmail(mail);

                expectOnePost();
            });

            it("sends password reset email using plain/html for explicit french user", async () => {
                const mail = createPasswordResetMail({ locale: "fr" });
                await adapter.sendPasswordResetEmail(mail);

                expectOnePost();
                const sentEmail = requests[0].body;
                expect(sentEmail.subject).toBe("Réinitialiser mon mot de passe sur Test App");
            });
        });
    });

    /**
     * getIndividualOptions tests
     */
    describe("getIndividualOptions callback", () => {
        it("merges individual options when callback returns options", async () => {
            const adapter = createAdapter({
                getIndividualOptions: () => {
                    return {
                        fromName: "Custom Sender",
                        fromEmail: "custom@test.com"
                    };
                },
                // Minimal required options
                passwordResetSubject: { en: "Reset" },
                passwordResetTextPart: { en: "Reset text" },
                passwordResetHtmlPart: { en: "Reset html" },
                verificationEmailSubject: { en: "Verify" },
                verificationEmailTextPart: { en: "Verify text" },
                verificationEmailHtmlPart: { en: "Verify html" }
            });

            const mail = createMail();
            await adapter.sendMail(mail);

            const sentEmail = requests[0].body;
            expect(sentEmail.sender).toEqual({ name: "Custom Sender", email: "custom@test.com" });
        });

        it("handles async getIndividualOptions callback", async () => {
            const adapter = createAdapter({
                getIndividualOptions: () => Promise.resolve({
                    fromName: "Async Sender",
                    fromEmail: "async@test.com"
                }),
                // Minimal required options
                passwordResetSubject: { en: "Reset" },
                passwordResetTextPart: { en: "Reset text" },
                passwordResetHtmlPart: { en: "Reset html" },
                verificationEmailSubject: { en: "Verify" },
                verificationEmailTextPart: { en: "Verify text" },
                verificationEmailHtmlPart: { en: "Verify html" }
            });

            const mail = createMail();
            await adapter.sendMail(mail);

            const sentEmail = requests[0].body;
            expect(sentEmail.sender).toEqual({ name: "Async Sender", email: "async@test.com" });
        });
    });

    /**
     * F14: placeholders in plain/html emails
     */
    describe("placeholders in plain/html emails", () => {
        const P = key => `{{ params.${key} }}`;
        const twice = key => `${P(key)} | ${P(key)}`;
        const plainOptions = (part, extra = {}) => ({
            passwordResetSubject: { en: part },
            passwordResetTextPart: { en: part },
            passwordResetHtmlPart: { en: part },
            verificationEmailSubject: { en: part },
            verificationEmailTextPart: { en: part },
            verificationEmailHtmlPart: { en: part },
            ...extra
        });
        const linkMail = (overrides = {}) => ({ user: createMockUser(), appName: "Test App", link: "https://test.com/reset", ...overrides });
        const sendFns = ["sendMail", "sendPasswordResetEmail", "sendVerificationEmail"];

        it("sendMail replaces every placeholder, each appearing twice, in subject, text and html", async () => {
            const keys = ["email", "appName", "link", "linkShort", "username", "hostUrl"];
            const adapter = createAdapter({ hostUrl: "https://host.test" });
            const body = keys.map(twice).join(" ");
            await adapter.sendMail(createMail({ subject: body, text: body, html: body }));
            const expected = "user@test.com | user@test.com Test App | Test App https://test.com/reset | https://test.com/reset " +
                "test.com/reset | test.com/reset testuser | testuser https://host.test | https://host.test";
            const sent = requests[0].body;
            expect(sent.subject).toBe(expected);
            expect(sent.textContent).toBe(expected);
            expect(sent.htmlContent).toBe(expected);
            expect(JSON.stringify(sent)).not.toContain("{{ params.");
        });

        it("link emails replace every link in subject, text and html", async () => {
            const adapter = createAdapter(plainOptions(`a ${twice("link")}`));
            await adapter.sendPasswordResetEmail(linkMail());
            await adapter.sendVerificationEmail(linkMail());
            expect(requests.length).toBe(2);
            requests.forEach(({ body }) => {
                [body.subject, body.textContent, body.htmlContent].forEach(part => {
                    expect(part).toBe("a https://test.com/reset | https://test.com/reset");
                });
            });
        });

        it("link emails fill in the username", async () => {
            const adapter = createAdapter(plainOptions(`u ${twice("username")}`));
            await adapter.sendVerificationEmail(linkMail({ user: createMockUser({ username: "testuser" }) }));
            await adapter.sendPasswordResetEmail(linkMail({ user: createMockUser({ username: "testuser" }) }));
            expect(requests.length).toBe(2);
            requests.forEach(({ body }) => {
                [body.subject, body.textContent, body.htmlContent].forEach(part => expect(part).toBe("u testuser | testuser"));
            });
        });

        it("sendMail leaves a value that itself holds a placeholder as it is", async () => {
            const adapter = createAdapter();
            await adapter.sendMail(createMail({ appName: P("link"), subject: P("appName"), text: "", html: "" }));
            expect(requests[0].body.subject).toBe(P("link"));
        });

        [["$&", "https://test.com/r?a=1$&b=2"], ["$$", "https://test.com/r?a=1$$b=2"], ["$`", "https://test.com/r?a=1$`b=2"],
            ["$'", "https://test.com/r?a=1$'b=2"], ["$1", "https://test.com/r?a=1$1b=2"]].forEach(([pattern, link]) => {
            it(`a ${pattern} in a value is sent unchanged`, async () => {
                const adapter = createAdapter(plainOptions(`x ${P("link")}`));
                await adapter.sendMail(createMail({ link, subject: `x ${P("link")}`, text: `x ${P("link")}`, html: `x ${P("link")}` }));
                await adapter.sendVerificationEmail(linkMail({ link }));
                requests.forEach(({ body }) => {
                    [body.subject, body.textContent, body.htmlContent].forEach(part => expect(part).toBe(`x ${link}`));
                });
            });
        });

        describe("getIndividualOptions is called once per email", () => {
            const send = {
                sendMail: (adapter, mail) => adapter.sendMail({ ...mail, subject: "s", text: "t", html: "h" }),
                sendPasswordResetEmail: (adapter, mail) => adapter.sendPasswordResetEmail(mail),
                sendVerificationEmail: (adapter, mail) => adapter.sendVerificationEmail(mail)
            };
            const paths = { plain: {}, template: { passwordResetTemplateId: { en: 7 }, verificationEmailTemplateId: { en: 5 } } };

            sendFns.forEach(fn => Object.keys(paths).forEach(path => {
                if (fn === "sendMail" && path === "template") {
                    return;
                }
                it(`${fn} on the ${path} path calls it once with the caller's own mail`, async () => {
                    const getIndividualOptions = jasmine.createSpy("getIndividualOptions").and.returnValue({});
                    const adapter = createAdapter({ getIndividualOptions, ...paths[path] });
                    const mail = fn === "sendMail" ? createMail({ subject: "s", text: "t", html: "h" }) : linkMail();
                    await adapter[fn](mail);
                    expect(getIndividualOptions).toHaveBeenCalledTimes(1);
                    expect(getIndividualOptions.calls.argsFor(0).length).toBe(1);
                    expect(getIndividualOptions.calls.argsFor(0)[0]).toBe(mail);
                    expect(mail.user).toBeDefined();
                });
            }));

            it("the plain/html path of a link email takes the sender from that single call", async () => {
                const getIndividualOptions = jasmine.createSpy("getIndividualOptions").and.callFake(mail =>
                    mail.user ? { fromName: "Custom Sender", fromEmail: "custom@test.com" } : {});
                const adapter = createAdapter({ getIndividualOptions });
                await send.sendVerificationEmail(adapter, linkMail());
                await send.sendPasswordResetEmail(adapter, linkMail());
                expect(getIndividualOptions).toHaveBeenCalledTimes(2);
                requests.forEach(({ body }) => expect(body.sender).toEqual({ name: "Custom Sender", email: "custom@test.com" }));
            });
        });
    });

    /**
     * Error handling tests
     */
    describe("Error handling", () => {
        it("propagates errors from Brevo API", async () => {
            reply = { status: 400, body: { code: "invalid_parameter", message: "API Error" } };
            spyOn(console, "log");

            const adapter = createAdapter({
                // Minimal required options
                passwordResetSubject: { en: "Reset" },
                passwordResetTextPart: { en: "Reset text" },
                passwordResetHtmlPart: { en: "Reset html" },
                verificationEmailSubject: { en: "Verify" },
                verificationEmailTextPart: { en: "Verify text" },
                verificationEmailHtmlPart: { en: "Verify html" }
            });
            const mail = createMail();

            await expectAsync(adapter.sendMail(mail)).toBeRejected();
            expect(console.log).toHaveBeenCalled();
        });

        it("logs and re-throws errors from template-based sending", async () => {
            reply = { status: 400, body: { code: "invalid_parameter", message: "Template API Error" } };
            spyOn(console, "log");

            const adapter = createAdapter({
                verificationEmailTemplateId: { en: 100 },
                // Minimal required options
                passwordResetSubject: { en: "Reset" },
                passwordResetTextPart: { en: "Reset text" },
                passwordResetHtmlPart: { en: "Reset html" },
                verificationEmailSubject: { en: "Verify" },
                verificationEmailTextPart: { en: "Verify text" },
                verificationEmailHtmlPart: { en: "Verify html" }
            });
            const mail = createMail({ link: "https://test.com/verify" });

            await expectAsync(adapter.sendVerificationEmail(mail)).toBeRejected();
            expect(console.log).toHaveBeenCalled();
        });

        it("prints one line with the status and the message, never the api key", async () => {
            reply = { status: 400, body: { code: "invalid_parameter", message: "Line API Error" } };
            spyOn(console, "log");

            const adapter = createAdapter({
                passwordResetSubject: { en: "Reset" },
                passwordResetTextPart: { en: "Reset text" },
                passwordResetHtmlPart: { en: "Reset html" },
                verificationEmailSubject: { en: "Verify" },
                verificationEmailTextPart: { en: "Verify text" },
                verificationEmailHtmlPart: { en: "Verify html" }
            });

            await expectAsync(adapter.sendMail(createMail())).toBeRejected();
            expect(console.log).toHaveBeenCalledTimes(1);
            const [line, ...rest] = console.log.calls.argsFor(0);
            expect(rest.length).toBe(0);
            expect(line).toMatch(/^SendinBlueAdapter send failed: 400 /);
            expect(line).not.toContain("test-api-key");
        });
    });
});