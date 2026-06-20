module.exports = {
  root: true,
  parser: "@typescript-eslint/parser",
  plugins: ["@typescript-eslint"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  env: { browser: true, es2020: true },
  ignorePatterns: [
    "dist",
    "src/**/*.js",
    // v1 / legacy files kept for porting reference (Plans 2-4); remove when those plans complete
    "docs/**",
    "js/**",
    "res/**",
    "webpack.config.js",
    "node_modules/**",
  ],
};
