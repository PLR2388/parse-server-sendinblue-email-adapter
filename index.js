/**
 * @module SendinBlue adapter for parse-server
 * @description Used to send reset password, verification and plain emails through SendinBlue/Brevo
 */
const { BrevoClient } = require("@getbrevo/brevo");

const sendinBlueAdapter = options => {
    // check the required options
    if (!options || !options.apiKey ||
        !options.fromName || !options.fromEmail ||
        !options.translation || !options.translation["default"]
    ) {
        throw new Error("SendinBlueAdapter requires: an API key, a default email for the sender, a default name for the sender and the translation default options.");
    }

    // check the password reset options
    if (!options.passwordResetTemplateId &&
        (!options.passwordResetSubject || !options.passwordResetTextPart || !options.passwordResetHtmlPart)
    ) {
        throw new Error("If passwordResetTemplateId is not set, you have to define passwordResetSubject, passwordResetTextPart and passwordResetHtmlPart.");
    }

    // check the validation options
    if (!options.verificationEmailTemplateId &&
        (!options.verificationEmailSubject || !options.verificationEmailTextPart || !options.verificationEmailHtmlPart)
    ) {
        throw new Error("If verificationEmailTemplateId is not set, you have to define verificationEmailSubject, verificationEmailTextPart and verificationEmailHtmlPart.");
    }

    // one client per adapter, reused by every send
    const client = new BrevoClient({ apiKey: options.apiKey });

    /**
     * @function getUserValue
     * @description Safely get a value from mail.user.get(key) with fallback.
     * Handles cases where mail.user is undefined or doesn't have a .get method.
     */
    const getUserValue = (mail, key, fallback = "") => {
        if (mail.user && typeof mail.user.get === "function") {
            try {
                const value = mail.user.get(key);
                return value !== undefined && value !== null ? value : fallback;
            } catch {
                return fallback;
            }
        }
        return fallback;
    };

    /**
     * @function logFailure
     * @description Print one line for a failed send: the status and the message, with the API key masked.
     * Prints nothing else, so neither the SDK error nor the request (which holds the key) reaches the console.
     */
    const logFailure = e => {
        const status = e && (e.statusCode ?? e.status);
        const message = e && e.message !== undefined ? e.message : String(e);
        console.log(`SendinBlueAdapter send failed: ${status ?? "no status"} ${message}`.split(options.apiKey).join("***"));
    };

    /**
     * @function getOptions
     * @description Get the [individual] options for the specific mailing task
     */
    const getOptions = mail => {
        if (options.getIndividualOptions) {
            return Promise.resolve(options.getIndividualOptions(mail)).then(opts => Object.assign({}, options, opts));
        } else {
            return Promise.resolve(options);
        }
    };

    /**
     * @function replaceVariables
     * @description Replace the email, application's name, link, username and host variables
     * with the correct value into the given text: every occurrence, in one pass.
     * A function replacer inserts the values as they are, so no String.replace pattern ($&, $1...) is read in them.
     */
    const replaceVariables = (text, mail) => {
        if (!text) {
            return text;
        }
        const link = mail.link || "";
        const values = {
            email: mail.to || "",
            appName: mail.appName || "",
            link,
            linkShort: link.replace(/^https?:\/\//i, ""),
            username: getUserValue(mail, "username"),
            hostUrl: options.hostUrl || ""
        };
        return text.replace(/{{ params\.(email|appName|link|linkShort|username|hostUrl) }}/g, (match, key) => values[key]);
    };

    /**
     * @function sendLink
     * @description Sends the reset password or verify email links
     */
    const sendLink = (mail, opts, linkOptions) => {
        const { templates, subjects, textParts, htmlParts } = linkOptions;

        // lookup for email in username field if email is undefined
        const email = getUserValue(mail, "email", mail.to || "");
        const name = getUserValue(mail, "firstName", getUserValue(mail, "username", mail.to || ""));

        // look if a locale field is defined for the User class
        let locale = options.translation["default"];

        if (options.translation.locale) {
            const user_locale = getUserValue(mail, options.translation.locale);
            if (user_locale) {
                locale = user_locale;
            }
        }

        // get the template id according to the locale of the user
        if (templates) {
            let templateId = templates[locale];

            if (!templateId) {
                templateId = templates[options.translation["default"]];
            }

            // construct and send the request to Brevo
            const request = {
                to: [{email, name}],
                templateId,
                params: {
                    "appName": mail.appName || "",
                    "link": mail.link || "",
                    "linkShort": (mail.link || "").replace(/^https?:\/\//i, ""),
                    "username": getUserValue(mail, "username"),
                    "hostUrl": options.hostUrl || "",
                }
            };

            return new Promise((resolve, reject) => {
                client.transactionalEmails.sendTransacEmail(request).then(resolve, reject);
            })["catch"]((e) => {
                logFailure(e);
                throw e;
            });
        } else {
            // if not template was defined, use the plain/html options
            return sendPlain({
                appName: mail.appName || "",
                link: mail.link || "",
                to: email,
                user: mail.user,
                subject: subjects[locale] ? subjects[locale] : subjects[options.translation["default"]],
                text: textParts[locale] ? textParts[locale] : textParts[options.translation["default"]],
                html: htmlParts[locale] ? htmlParts[locale] : htmlParts[options.translation["default"]]
            }, opts);
        }
    };

    /**
     * @function sendPasswordResetEmail
     * @description Sends the link to reset the password
     */
    const sendPasswordResetEmail = mail => getOptions(mail).then(opts => sendLink(mail, opts, {
        templates: opts.passwordResetTemplateId,
        subjects: opts.passwordResetSubject,
        textParts: opts.passwordResetTextPart,
        htmlParts: opts.passwordResetHtmlPart
    }));

    /**
     * @function sendVerificationEmail
     * @description Sends the link to verify an email
     */
    const sendVerificationEmail = mail => getOptions(mail).then(opts => sendLink(mail, opts, {
        templates: opts.verificationEmailTemplateId,
        subjects: opts.verificationEmailSubject,
        textParts: opts.verificationEmailTextPart,
        htmlParts: opts.verificationEmailHtmlPart
    }));

    /**
     * @function sendPlain
     * @description Sends a plain/html email with the given merged options.
     * Does not call getIndividualOptions: the caller already did, once.
     */
    const sendPlain = (mail, opts) => {
        // replace the variables into the subject, plain text and html text
        const subject = replaceVariables(mail.subject || "", mail);
        const text = replaceVariables(mail.text || "", mail);
        const html = replaceVariables(mail.html || "", mail);

        // construct and send the request to Brevo
        const request = {
            sender: {
                name: opts.fromName,
                email: opts.fromEmail
            },
            to: [{email: mail.to}],
            subject,
            textContent: text,
            htmlContent: html
        };

        return new Promise((resolve, reject) => {
            client.transactionalEmails.sendTransacEmail(request).then(resolve, reject);
        })["catch"]((e) => {
            logFailure(e);
            throw e;
        });
    };

    /**
     * @function sendMail
     * @description Sends a pre-defined email
     */
    const sendMail = mail => getOptions(mail).then(opts => sendPlain(mail, opts));

    return Object.freeze({
        sendVerificationEmail,
        sendPasswordResetEmail,
        sendMail
    });
};

module.exports = sendinBlueAdapter;