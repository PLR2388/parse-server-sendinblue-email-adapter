const js = require("@eslint/js");

module.exports = [
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "commonjs",
            globals: {
                console: "readonly",
                module: "readonly",
                require: "readonly",
                Promise: "readonly",
                describe: "readonly",
                it: "readonly",
                beforeEach: "readonly",
                afterEach: "readonly",
                expect: "readonly",
                fail: "readonly"
            }
        },
        rules: {
            // Best practices
            "array-callback-return": "error",
            "block-scoped-var": "error",
            "curly": ["error", "all"],
            "default-case-last": "error",
            "default-param-last": "error",
            "dot-notation": ["error", {"allowKeywords": false}],
            "eqeqeq": "error",
            "no-constructor-return": "error",
            "no-empty-function": "error",
            "no-invalid-this": "error",
            "no-lonely-if": "error",
            "no-multi-assign": "error",
            "no-negated-condition": "error",
            "no-new": "error",
            "no-return-assign": "error",
            "no-self-compare": "error",
            "no-template-curly-in-string": "error",
            "no-unmodified-loop-condition": "error",
            "no-unreachable-loop": "error",
            "no-useless-catch": "warn",
            "no-useless-concat": "error",
            "no-useless-constructor": "error",
            "no-useless-return": "error",
            "no-var": "error",
            "object-shorthand": "error",
            "operator-assignment": "error",
            "prefer-arrow-callback": "error",
            "prefer-const": "error",
            "prefer-exponentiation-operator": "error",
            "prefer-template": "error",
            "require-await": "error",
            "yoda": "error",

            // Variables
            "init-declarations": "error",
            "no-use-before-define": ["error", {"functions": false, "variables": false}],

            // Possible problems
            "no-promise-executor-return": "error",
            "no-self-assign": "error",
            "no-loss-of-precision": "error",
            "no-unsafe-optional-chaining": "error",
            "valid-typeof": "error",

            // Complexity limits
            "max-lines": ["warn", {"max": 500}],
            "max-lines-per-function": ["warn", {
                "max": 50,
                "skipBlankLines": true,
                "skipComments": true
            }],
            "max-params": "warn",

            // Magic numbers
            "no-magic-numbers": ["error", {
                "ignoreArrayIndexes": true,
                "ignoreClassFieldInitialValues": true,
                "ignoreDefaultValues": true,
                "ignore": [0, 1, 2, -1, 3, -2]
            }]
        }
    },
    {
        files: ["spec/**/*.js"],
        languageOptions: {
            globals: {
                beforeAll: "readonly",
                afterAll: "readonly",
                pending: "readonly",
                spyOn: "readonly",
                expectAsync: "readonly",
                jasmine: "readonly",
                __dirname: "readonly",
                process: "readonly",
                Buffer: "readonly",
                Headers: "readonly",
                Request: "readonly",
                Response: "readonly",
                setTimeout: "readonly",
                clearTimeout: "readonly"
            }
        },
        rules: {
            "dot-notation": "off", // specs read options by their real names, such as translation.default
            "init-declarations": "off", // specs declare in describe and assign in beforeEach
            "max-lines": "off", // a spec file holds every case of one subject
            "max-lines-per-function": "off", // a describe callback holds a whole suite
            "max-params": "off", // a spec helper takes the send, its options and the expected values
            "no-invalid-this": "off", // a fetch wrapper passes its own this on with apply
            "no-magic-numbers": "off", // HTTP statuses, timeouts and counts are the data under test
            "no-negated-condition": "off", // spec helpers keep the branch order of the code they mirror
            "no-useless-assignment": "off", // a spec resets a value to null in catch, so the reader sees both outcomes
            "no-var": "off", // a spec copies Parse Server 9.12.0's AdapterLoader code word for word
            "require-await": "off" // fakes are async to match the signature of fetch
        }
    }
];
