/**
 * @module Request tests for the SendinBlue adapter
 * @description Runs the adapter with the real @getbrevo/brevo SDK. The only fake is globalThis.fetch: it records each
 * request the SDK sends, answers it, and is put back after each test. No network access.
 */

const ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const INDEX = require.resolve("../index.js");
const SDK = require.resolve("@getbrevo/brevo");
// a wrong URL is answered 599, which the SDK retries for about 3 seconds before it rejects
const TEST_TIMEOUT_MS = 20000;

describe("Brevo request through the real SDK", () => {
    let requests;
    let originalFetch;
    let originalTimeout;
    let sendinBlueAdapter;

    /** The fake fetch: records the request, answers 201, or 599 when the URL is not the transactional email endpoint. */
    const fakeFetch = async (input, init) => {
        const text = init && init.body !== undefined ? init.body : await input.clone?.().text();
        const request = {
            url: String(input.url || input),
            method: ((init && init.method) || input.method || "GET").toUpperCase(),
            headers: new Headers((init && init.headers) || input.headers),
            body: text ? JSON.parse(text) : null
        };
        requests.push(request);
        if (request.url !== ENDPOINT) {
            return new Response("{}", { status: 599 });
        }
        return new Response("{\"messageId\":\"<f2@test>\"}", { status: 201, headers: { "content-type": "application/json" } });
    };

    beforeAll(() => {
        originalTimeout = jasmine.DEFAULT_TIMEOUT_INTERVAL;
        jasmine.DEFAULT_TIMEOUT_INTERVAL = TEST_TIMEOUT_MS;
    });

    afterAll(() => {
        jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
    });

    beforeEach(() => {
        requests = [];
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

    const LINK_METHODS = [
        { method: "sendPasswordResetEmail", prefix: "passwordReset", word: "Reset", link: "https://test.com/reset" },
        { method: "sendVerificationEmail", prefix: "verificationEmail", word: "Verify", link: "https://test.com/verify" }
    ];

    const plainOptions = ({ prefix, word }) => ({
        [`${prefix}Subject`]: { en: `${word} {{ params.appName }}` },
        [`${prefix}TextPart`]: { en: `${word} {{ params.email }} {{ params.link }}` },
        [`${prefix}HtmlPart`]: { en: `<a href="{{ params.link }}">${word} {{ params.email }}</a>` }
    });

    /** A valid adapter. No template id by default, so a test chooses template or plain/html. */
    const createAdapter = (overrides = {}) => sendinBlueAdapter({
        apiKey: "test-api-key",
        fromName: "Test Sender",
        fromEmail: "sender@test.com",
        hostUrl: "https://host.test",
        translation: { default: "en", locale: "locale" },
        ...plainOptions(LINK_METHODS[0]),
        ...plainOptions(LINK_METHODS[1]),
        ...overrides
    });

    const createMockUser = (props = {}) => {
        const user = { email: "user@test.com", username: "testuser", firstName: "Test", locale: "en", ...props };
        user.get = key => user[key];
        return user;
    };

    const createMail = (overrides = {}) => ({
        user: createMockUser(),
        appName: "Test App",
        link: "https://test.com/reset",
        to: "user@test.com",
        ...overrides
    });

    /** Checks of the single request: endpoint and method, then the api-key header. */
    const expectOnePost = () => {
        expect(requests.length).toBe(1);
        expect(requests[0].url).toBe(ENDPOINT);
        expect(requests[0].method).toBe("POST");
    };

    const expectApiKey = () => {
        expect(requests[0].headers.get("api-key")).toBe("test-api-key");
    };

    describe("sendMail", () => {
        const mail = () => createMail({
            subject: "[Test] {{ params.appName }}",
            text: "Use your {{ params.email }} here for {{ params.appName }} : {{ params.link }}",
            html: "<a href=\"{{ params.link }}\">{{ params.email }}</a> for <b>{{ params.appName }}</b>"
        });

        it("sends exactly one POST to the transactional email endpoint", async () => {
            await createAdapter().sendMail(mail());

            expectOnePost();
        });

        it("sends the api-key header and the recipient", async () => {
            await createAdapter().sendMail(mail());

            expectApiKey();
            expect(requests[0].body.to).toEqual([{ email: "user@test.com" }]);
        });

        it("sends the sender, subject, text and HTML with the variables replaced", async () => {
            await createAdapter().sendMail(mail());

            expect(requests[0].body).toEqual({
                sender: { name: "Test Sender", email: "sender@test.com" },
                to: [{ email: "user@test.com" }],
                subject: "[Test] Test App",
                textContent: "Use your user@test.com here for Test App : https://test.com/reset",
                htmlContent: "<a href=\"https://test.com/reset\">user@test.com</a> for <b>Test App</b>"
            });
        });
    });

    LINK_METHODS.forEach((linkMethod) => {
        const { method, prefix, word, link } = linkMethod;

        describe(method, () => {
            const mail = () => ({ user: createMockUser({ locale: "fr" }), appName: "Test App", link });

            describe("Use template", () => {
                let adapter;

                beforeEach(() => {
                    adapter = createAdapter({ [`${prefix}TemplateId`]: { en: 100, fr: 200 } });
                });

                it("sends exactly one POST to the transactional email endpoint", async () => {
                    await adapter[method](mail());

                    expectOnePost();
                });

                it("sends the api-key header and the recipient with the user's name", async () => {
                    await adapter[method](mail());

                    expectApiKey();
                    expect(requests[0].body.to).toEqual([{ email: "user@test.com", name: "Test" }]);
                });

                it("sends the template id of the user's language and the params", async () => {
                    await adapter[method](mail());

                    expect(requests[0].body).toEqual({
                        to: [{ email: "user@test.com", name: "Test" }],
                        templateId: 200,
                        params: {
                            appName: "Test App",
                            link,
                            linkShort: link.replace("https://", ""),
                            username: "testuser",
                            hostUrl: "https://host.test"
                        }
                    });
                });
            });

            describe("Use plain/html options", () => {
                let adapter;

                beforeEach(() => {
                    adapter = createAdapter();
                });

                it("sends exactly one POST to the transactional email endpoint", async () => {
                    await adapter[method](mail());

                    expectOnePost();
                });

                it("sends the api-key header and the recipient", async () => {
                    await adapter[method](mail());

                    expectApiKey();
                    expect(requests[0].body.to).toEqual([{ email: "user@test.com" }]);
                });

                it("sends the sender, subject, text and HTML with the variables replaced", async () => {
                    await adapter[method](mail());

                    expect(requests[0].body).toEqual({
                        sender: { name: "Test Sender", email: "sender@test.com" },
                        to: [{ email: "user@test.com" }],
                        subject: `${word} Test App`,
                        textContent: `${word} user@test.com ${link}`,
                        htmlContent: `<a href="${link}">${word} user@test.com</a>`
                    });
                });
            });
        });
    });
});
