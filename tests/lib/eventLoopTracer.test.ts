import { describe, expect, it } from "vitest";
import {
  DEFAULT_EVENT_LOOP_CODE,
  generateEventLoopTrace,
} from "@/lib/eventLoopTracer";

function finalLogs(code: string): string[] {
  const steps = generateEventLoopTrace(code);
  return steps[steps.length - 1].consoleLogs;
}

describe("generateEventLoopTrace", () => {
  it("traces the default async/await + Promise + setTimeout script in exact order", () => {
    const steps = generateEventLoopTrace(DEFAULT_EVENT_LOOP_CODE);
    expect(steps.length).toBeGreaterThan(5);
    expect(steps[0].consoleLogs).toEqual([]);
    expect(steps[steps.length - 1].phase).toBe("done");
    expect(steps[steps.length - 1].consoleLogs).toEqual(["A", "B", "E", "C", "D"]);
  });

  it("drains Promise.then and queueMicrotask before setTimeout macrotasks", () => {
    const code = `
      setTimeout(() => console.log('timeout'), 0);
      Promise.resolve().then(() => console.log('promise-1')).then(() => console.log('promise-2'));
      queueMicrotask(() => console.log('microtask'));
      console.log('sync');
    `;
    expect(finalLogs(code)).toEqual([
      "sync",
      "promise-1",
      "microtask",
      "promise-2",
      "timeout",
    ]);
  });

  it("orders macrotasks by delay and preserves registration order for ties", () => {
    const code = `
      setTimeout(() => console.log('slow'), 50);
      setTimeout(() => console.log('fast-1'), 0);
      setTimeout(() => console.log('fast-2'), 0);
    `;
    expect(finalLogs(code)).toEqual(["fast-1", "fast-2", "slow"]);
  });

  it("supports async arrow functions, Promise.all, catch, and finally", () => {
    const code = `
      const fn = async () => {
        console.log('start');
        const values = await Promise.all([Promise.resolve(1), Promise.resolve(2)]);
        console.log(values);
      };
      fn();
      Promise.reject('boom')
        .catch((err) => console.log('caught', err))
        .finally(() => console.log('finally'));
    `;
    expect(finalLogs(code)).toEqual([
      "start",
      "caught boom",
      "[1,2]",
      "finally",
    ]);
  });

  it("handles formatting edge cases, escaped strings, comments, console methods, and Promise edge cases", () => {
    const code = `
      async function withStrings() {
        // await in line comment
        /* await in block comment */
        const s = "it\\"s \\n await console.log('nope')";
        const o = {};
        o.self = o;
        console.log(undefined, null, function named() {}, () => {}, o, s);
        await Promise.resolve(Promise.resolve("nested"));
      }
      withStrings();

      async function failing() {
        await Promise.reject("rejected-await");
      }
      failing().catch((e) => console.warn(e));

      new Promise(() => { throw "sync-throw"; }).catch((e) => console.error(e));
      new Promise((_, reject) => {
        reject("r1");
        reject("r2");
      }).catch((e) => console.log(e));
      new Promise((resolve) => {
        resolve(Promise.resolve("unwrapped"));
      }).then((v) => console.info(v));
      new Promise((resolve) => {
        resolve("first");
        resolve("ignored-second");
      }).then((v) => console.info(v));
      const ml = \`line1
line2 \\
line3\`;
      // line comment at end of file
      /* block comment
         spanning lines */
      console['log'](ml);
      setTimeout(() => {
        setTimeout(() => console.log("nested-a"), 10);
        setTimeout(() => console.log("nested-b"), 0);
      }, 0);
      setTimeout(() => {}, 0);
      async function noThrow() { return 1; }
      noThrow();
      async function edgeWords() {
        const awaitable = 1;
        const myawait = 2;
        console.log(awaitable, myawait);
      }
      edgeWords();
      /* unclosed? no */ const x = 0; console.log(x);

      Promise.all([]).then((arr) => console.log(arr));
      Promise.resolve("pass").then().then((v) => console.log(v));
      Promise.reject("rej-pass").then(undefined, undefined).catch((e) => console.log(e));
      Promise.resolve("ok").then(() => { throw "cb-throw"; }).catch((e) => console.log(e));
      Promise.resolve("v").finally(() => {}).then((v) => console.log(v));
      Promise.reject("e").finally(() => {}).catch((e) => console.log(e));
      setTimeout(() => console.log("bad-delay"), "NaN");
      setTimeout("not-a-fn", 0);
      setTimeout(() => {
        setTimeout(() => console.log("nested-timer"), 0);
      }, 0);
    `;
    const logs = finalLogs(code);
    expect(logs).toContain("rejected-await");
    expect(logs).toContain("sync-throw");
    expect(logs).toContain("unwrapped");
    expect(logs).toContain("[]");
    expect(logs).toContain("pass");
    expect(logs).toContain("rej-pass");
    expect(logs).toContain("cb-throw");
    expect(logs).toContain("nested-timer");
  });

  it("handles async functions/arrows with escaped quotes and comments inside bodies", () => {
    const code = `
      const arrow = async () => {
        const a = "escaped \\" }";
        // } comment
        /* } block */
        await Promise.resolve();
        console.log(a);
      };
      arrow();
    `;
    expect(finalLogs(code)).toEqual(['escaped " }']);
  });

  it("handles scripts with no console logs and stops on unclosed async brace", () => {
    const steps = generateEventLoopTrace("const x = 1;");
    expect(steps[steps.length - 1].explanation).toContain("(none)");
    expect(() => generateEventLoopTrace("async function broken() {")).toThrow();
    expect(() => generateEventLoopTrace("const a = async () => {")).toThrow();

    // Unclosed block comments & leading await / timers at index 0
    expect(() => generateEventLoopTrace("/* unclosed")).toThrow();
    expect(() => generateEventLoopTrace("async function c() { /* unclosed }")).toThrow();
    expect(finalLogs("setTimeout(() => console.log('t0'), 0);")).toEqual(["t0"]);
    expect(finalLogs("queueMicrotask(() => console.log('m0'));")).toEqual(["m0"]);
    expect(
      finalLogs(
        "async function two() { await Promise.resolve(1); await Promise.resolve(2); console.log('done2'); } two();",
      ),
    ).toEqual(["done2"]);
    expect(finalLogs("async function edge(){await Promise.resolve();console.log('e');}edge();")).toEqual(["e"]);
    expect(finalLogs("async function end(){const x = 1; await}")).toEqual([]);
  });

  it("does not transform await or console.log inside strings and comments", () => {
    const code = `
      // console.log('commented')
      /* await fake() */
      const msg = "await console.log('literal')";
      console.log(msg);
    `;
    expect(finalLogs(code)).toEqual(["await console.log('literal')"]);
  });

  it("throws when execution exceeds the step safety cap", () => {
    const code = `
      function loop() {
        queueMicrotask(loop);
      }
      loop();
    `;
    expect(() => generateEventLoopTrace(code)).toThrow(/exceeded/i);
  });

  it("throws when event loop loopGuard exceeds MAX_STEPS", () => {
    const code = `
      function spam() {
        for (let i = 0; i < 10; i++) queueMicrotask(spam);
      }
      spam();
    `;
    expect(() => generateEventLoopTrace(code)).toThrow(/exceeded/i);
  });

  it("throws a syntax error for invalid JavaScript", () => {
    expect(() => generateEventLoopTrace("function broken( {")).toThrow();
  });
});
