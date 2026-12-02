module.exports = {
    testEnvironment: "node",
    testMatch: ["<rootDir>/tests/**/*.test.js"],
    // The runtime can require ESM on Node 22; Jest 29 needs these dependencies transformed.
    transform: {
        "^.+[.]js$": ["babel-jest", {
            plugins: [
                "@babel/plugin-transform-export-namespace-from",
                "@babel/plugin-transform-modules-commonjs"
            ]
        }]
    },
    transformIgnorePatterns: ["/node_modules/(?!(?:htmlparser2|domhandler|domelementtype|domutils|dom-serializer|entities)/)"],
    collectCoverageFrom: [
        "<rootDir>/controllers/**/*.js",
        "<rootDir>/models/**/*.js",
        "<rootDir>/routes/**/*.js",
        "<rootDir>/utils/**/*.js",
        "!<rootDir>/controllers/exportController.js",
        "!<rootDir>/utils/aiSchema.js",
        "!<rootDir>/utils/sectionLayout.js",
        "!**/node_modules/**"
    ],
    coverageThreshold: {
        global: {
            lines: 80,
            statements: 80,
            functions: 80,
            branches: 70
        }
    }
};
