import { analyzeSource, groupDuplicateBodies } from "../audit-source-structure.mjs";

it("records parse failures rather than claiming complete structural coverage", () => {
  expect(analyzeSource("export class Broken { method() {}, }", "broken.js").parseError).toBeDefined();
  expect(analyzeSource("module.exports = {};", "fixture.cjs").parseError).toBeUndefined();
  expect(analyzeSource("export const element = <div/>;", "fixture.jsx").parseError).toBeUndefined();
});

it("scores nested functions independently", () => {
  const record = analyzeSource("function outer(a) { if (a) { return () => a ? 1 : 0; } return 0; }", "fixture.js");
  expect(record.functions.map(({ branches }) => branches)).toEqual([2, 2]);
});

it("counts explicit nested loops and switch branches", () => {
  const record = analyzeSource("function run(a) { for (;;) { while (a) { switch(a) { case 1: break; default: break; } } } }", "fixture.js");
  expect(record.functions[0]).toMatchObject({ name: "run", branches: 4, maxLoopDepth: 2 });
});

const body = (literal) => `{
  let result = 0;
  for (let i = 0; i < 10; i++) {
    if (i > 3) { result += i; }
  }
  return result + ${literal};
}`;

it("finds equivalent bodies across spacing and declaration names", () => {
  const a = analyzeSource(`function first() ${body('"value"')}`, "first.js");
  const b = analyzeSource(`\nfunction second() ${body("'value'")}`, "second.js");
  expect(groupDuplicateBodies([a, b])).toHaveLength(1);
  expect(groupDuplicateBodies([a, b])[0].map(({ path }) => path)).toEqual(["first.js", "second.js"]);
});

it("keeps literal and regular-expression changes distinct", () => {
  const records = ['"one"', '"two"', "/one/i", "/two/i", "10n"].map((literal, i) =>
    analyzeSource(`function run() ${body(literal)}`, `fixture-${i}.js`));
  expect(new Set(records.map((record) => record.functions[0].bodyHash)).size).toBe(5);
  expect(groupDuplicateBodies(records)).toEqual([]);
});
