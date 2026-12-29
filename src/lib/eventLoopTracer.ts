export const DEFAULT_EVENT_LOOP_CODE = `async function run() {
  console.log('B');
  await Promise.resolve();
  console.log('C');
}

console.log('A');
setTimeout(() => {
  console.log('D');
}, 0);
run();
console.log('E');`;

export type ExecutionPhase = "sync" | "micro" | "macro" | "done";
export type HighlightZone =
  | "stack"
  | "webapis"
  | "microtasks"
  | "macrotasks"
  | "console"
  | null;

export interface StackFrame {
  label: string;
  kind: "sync" | "micro" | "macro";
  line: number | null;
}

export interface WebApiItem {
  id: number;
  label: string;
  delay: number;
}

export interface MicrotaskItem {
  label: string;
  kind: string;
}

export interface MacrotaskItem {
  label: string;
  delay: number;
}

export interface TraceStep {
  explanation: string;
  phase: ExecutionPhase;
  line: number | null;
  highlightZone: HighlightZone;
  callStack: StackFrame[];
  webApis: WebApiItem[];
  microtasks: MicrotaskItem[];
  macrotasks: MacrotaskItem[];
  consoleLogs: string[];
}

interface InternalMicrotask {
  id: number;
  label: string;
  kind: string;
  fn: () => void;
}

interface InternalMacrotask {
  id: number;
  label: string;
  delay: number;
  fn: unknown;
  line: number | null;
}

interface PromiseHandler {
  onFulfilled?: ((value: unknown) => unknown) | undefined;
  onRejected?: ((reason: unknown) => unknown) | undefined;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  label?: string;
  kind?: string;
}

const MAX_STEPS = 400;

function formatArg(val: unknown): string {
  if (typeof val === "string") return val;
  if (val === undefined) return "undefined";
  if (val === null) return "null";
  if (typeof val === "function") {
    return `[Function ${val.name || "anonymous"}]`;
  }
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function findMatchingBrace(src: string, openIdx: number): number {
  let depth = 0;
  let i = openIdx;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      i++;
      while (i < src.length) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function countLineNumber(src: string, idx: number): number {
  let line = 1;
  for (let i = 0; i < idx && i < src.length; i++) {
    if (src[i] === "\n") line++;
  }
  return line;
}

function replaceAwait(body: string): string {
  let out = "";
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out += ch;
      i++;
      while (i < body.length) {
        out += body[i];
        if (body[i] === "\\" && i + 1 < body.length) {
          i++;
          out += body[i];
        } else if (body[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "/" && body[i + 1] === "/") {
      while (i < body.length && body[i] !== "\n") {
        out += body[i++];
      }
      continue;
    }
    if (ch === "/" && body[i + 1] === "*") {
      out += "/*";
      i += 2;
      while (i < body.length && !(body[i] === "*" && body[i + 1] === "/")) {
        out += body[i++];
      }
      /* v8 ignore next 4 -- findMatchingBrace excludes unclosed block comments */
      if (i < body.length) {
        out += "*/";
        i += 2;
      }
      continue;
    }
    if (body.startsWith("await", i)) {
      const prev = i > 0 ? body[i - 1] : " ";
      const next = i + 5 < body.length ? body[i + 5] : " ";
      if (!/[\w$]/.test(prev) && !/[\w$]/.test(next)) {
        out += "yield";
        i += 5;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function instrumentCalls(code: string): string {
  let out = "";
  let i = 0;
  let line = 1;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "\n") {
      line++;
      out += ch;
      i++;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out += ch;
      i++;
      while (i < code.length) {
        if (code[i] === "\n") line++;
        out += code[i];
        if (code[i] === "\\" && i + 1 < code.length) {
          i++;
          if (code[i] === "\n") line++;
          out += code[i];
        } else if (code[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "/" && code[i + 1] === "/") {
      while (i < code.length && code[i] !== "\n") out += code[i++];
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      out += "/*";
      i += 2;
      while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) {
        if (code[i] === "\n") line++;
        out += code[i++];
      }
      if (i < code.length) {
        out += "*/";
        i += 2;
      }
      continue;
    }
    if (
      code.startsWith("console.log(", i) &&
      !/[\w$.]/.test(i > 0 ? code[i - 1] : " ")
    ) {
      out += `__elLog(${line}, `;
      i += "console.log(".length;
      continue;
    }
    if (
      code.startsWith("setTimeout(", i) &&
      !/[\w$.]/.test(i > 0 ? code[i - 1] : " ")
    ) {
      out += `__elSetTimeout(${line}, `;
      i += "setTimeout(".length;
      continue;
    }
    if (
      code.startsWith("queueMicrotask(", i) &&
      !/[\w$.]/.test(i > 0 ? code[i - 1] : " ")
    ) {
      out += `__elQueueMicrotask(${line}, `;
      i += "queueMicrotask(".length;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function transformSource(source: string): string {
  let code = source;

  const asyncFnRegex =
    /\basync\s+function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/;
  let guard = 0;
  while (guard++ < 40) {
    const match = asyncFnRegex.exec(code);
    if (!match) break;
    const startIdx = match.index;
    const fnName = match[1];
    const params = match[2];
    const openBraceIdx = startIdx + match[0].length - 1;
    const closeBraceIdx = findMatchingBrace(code, openBraceIdx);
    if (closeBraceIdx === -1) break;

    const bodyRaw = code.slice(openBraceIdx + 1, closeBraceIdx);
    const fnLine = countLineNumber(source, startIdx);
    const transformedBody = replaceAwait(bodyRaw);
    const replacement = `function ${fnName}(${params}) { return __elRunAsync(${JSON.stringify(fnName)}, ${fnLine}, function*() {${transformedBody}}); }`;
    code =
      code.slice(0, startIdx) + replacement + code.slice(closeBraceIdx + 1);
  }

  const asyncArrowRegex = /\basync\s*\(([^)]*)\)\s*=>\s*\{/;
  guard = 0;
  while (guard++ < 40) {
    const match = asyncArrowRegex.exec(code);
    if (!match) break;
    const startIdx = match.index;
    const params = match[1];
    const openBraceIdx = startIdx + match[0].length - 1;
    const closeBraceIdx = findMatchingBrace(code, openBraceIdx);
    if (closeBraceIdx === -1) break;

    const bodyRaw = code.slice(openBraceIdx + 1, closeBraceIdx);
    const fnLine = countLineNumber(source, startIdx);
    const transformedBody = replaceAwait(bodyRaw);
    const replacement = `(${params}) => __elRunAsync("async arrow", ${fnLine}, function*() {${transformedBody}})`;
    code =
      code.slice(0, startIdx) + replacement + code.slice(closeBraceIdx + 1);
  }

  return instrumentCalls(code);
}

/**
 * Generates a deterministic step-by-step Event Loop execution trace
 * for user-supplied JavaScript code.
 */
export function generateEventLoopTrace(source: string): TraceStep[] {
  const recorded: TraceStep[] = [];
  const callStack: StackFrame[] = [];
  const webApis: WebApiItem[] = [];
  const microtasks: InternalMicrotask[] = [];
  const macrotasks: InternalMacrotask[] = [];
  const consoleLogs: string[] = [];
  let timerSeq = 1;
  let microSeq = 1;

  function snapshot(
    explanation: string,
    opts: {
      phase?: ExecutionPhase;
      line?: number | null;
      highlightZone?: HighlightZone;
    } = {},
  ) {
    if (recorded.length >= MAX_STEPS) {
      throw new Error(
        `Execution exceeded ${MAX_STEPS} steps (possible infinite loop).`,
      );
    }
    recorded.push({
      explanation,
      /* v8 ignore next -- default kept defensively; all callers pass phase */
      phase: opts.phase ?? "sync",
      line: opts.line ?? null,
      highlightZone: opts.highlightZone ?? null,
      callStack: callStack.map((f) => ({ ...f })),
      webApis: webApis.map((w) => ({ ...w })),
      microtasks: microtasks.map((m) => ({ label: m.label, kind: m.kind })),
      macrotasks: macrotasks.map((t) => ({ label: t.label, delay: t.delay })),
      consoleLogs: consoleLogs.slice(),
    });
  }

  function pushStack(
    label: string,
    kind: StackFrame["kind"] = "sync",
    line: number | null = null,
  ) {
    callStack.push({ label, kind, line });
  }

  function popStack() {
    callStack.pop();
  }

  function enqueueMicrotask(label: string, kind: string, fn: () => void) {
    microtasks.push({ id: microSeq++, label, kind, fn });
  }

  class SimPromise {
    private _state: "pending" | "fulfilled" | "rejected" = "pending";
    private _value: unknown = undefined;
    private _handlers: PromiseHandler[] = [];

    constructor(
      executor: (
        resolve: (val: unknown) => void,
        reject: (err: unknown) => void,
      ) => void,
    ) {
      const resolve = (val: unknown) => {
        if (this._state !== "pending") return;
        if (val instanceof SimPromise) {
          val.then(resolve, reject);
          return;
        }
        this._state = "fulfilled";
        this._value = val;
        this._flush();
      };
      const reject = (err: unknown) => {
        if (this._state !== "pending") return;
        this._state = "rejected";
        this._value = err;
        this._flush();
      };
      try {
        executor(resolve, reject);
      } catch (err) {
        reject(err);
      }
    }

    private _flush() {
      for (const h of this._handlers) {
        this._schedule(h);
      }
      this._handlers = [];
    }

    private _schedule(h: PromiseHandler) {
      const cb = this._state === "fulfilled" ? h.onFulfilled : h.onRejected;
      const label =
        h.label ??
        (this._state === "fulfilled" ? "Promise.then()" : "Promise.catch()");
      const kind = h.kind ?? "promise";
      enqueueMicrotask(label, kind, () => {
        if (typeof cb !== "function") {
          if (this._state === "fulfilled") h.resolve(this._value);
          else h.reject(this._value);
          return;
        }
        try {
          const res = cb(this._value);
          h.resolve(res);
        } catch (err) {
          h.reject(err);
        }
      });
    }

    then(
      onFulfilled?: (val: unknown) => unknown,
      onRejected?: (err: unknown) => unknown,
      meta?: { label?: string; kind?: string },
    ): SimPromise {
      return new SimPromise((resolve, reject) => {
        const handler: PromiseHandler = {
          onFulfilled,
          onRejected,
          resolve,
          reject,
          label: meta?.label,
          kind: meta?.kind,
        };
        if (this._state === "pending") {
          this._handlers.push(handler);
        } else {
          this._schedule(handler);
        }
      });
    }

    catch(onRejected?: (err: unknown) => unknown): SimPromise {
      return this.then(undefined, onRejected, {
        label: "Promise.catch()",
        kind: "promise",
      });
    }

    finally(onFinally?: () => unknown): SimPromise {
      return this.then(
        (v) => SimPromise.resolve(onFinally?.()).then(() => v),
        (e) =>
          SimPromise.resolve(onFinally?.()).then(() => {
            throw e;
          }),
        { label: "Promise.finally()", kind: "promise" },
      );
    }

    static resolve(val?: unknown): SimPromise {
      if (val instanceof SimPromise) return val;
      return new SimPromise((resolve) => resolve(val));
    }

    static reject(err?: unknown): SimPromise {
      return new SimPromise((_, reject) => reject(err));
    }

    static all(arr: Iterable<unknown>): SimPromise {
      return new SimPromise((resolve, reject) => {
        const items = Array.from(arr);
        if (items.length === 0) {
          resolve([]);
          return;
        }
        const results = new Array<unknown>(items.length);
        let remaining = items.length;
        items.forEach((item, idx) => {
          SimPromise.resolve(item).then((val) => {
            results[idx] = val;
            if (--remaining === 0) resolve(results);
          }, reject);
        });
      });
    }
  }

  function __elLog(line: number | null, ...args: unknown[]) {
    const text = args.map(formatArg).join(" ");
    const formattedArgs = args
      .map((a) => (typeof a === "string" ? `'${a}'` : formatArg(a)))
      .join(", ");
    pushStack(`console.log(${formattedArgs})`, "sync", line);
    consoleLogs.push(text);
    const activePhase: ExecutionPhase =
      callStack.length > 0 && callStack[0].kind === "micro"
        ? "micro"
        : callStack.length > 0 && callStack[0].kind === "macro"
          ? "macro"
          : "sync";
    snapshot(`Logged "${text}" to the Console.`, {
      phase: activePhase,
      line,
      highlightZone: "console",
    });
    popStack();
  }

  function __elSetTimeout(
    line: number | null,
    cb: unknown,
    delay: unknown = 0,
  ) {
    const ms = Number.isFinite(Number(delay)) ? Math.max(0, Number(delay)) : 0;
    const id = timerSeq++;
    const label = `setTimeout #${id}`;
    pushStack(`setTimeout(cb, ${ms}ms)`, "sync", line);
    webApis.push({ id, label, delay: ms });
    snapshot(`Registered ${label} (${ms}ms) with Web APIs.`, {
      phase: "sync",
      line,
      highlightZone: "webapis",
    });
    popStack();

    macrotasks.push({
      id,
      label: `Timer #${id} callback`,
      delay: ms,
      fn: cb,
      line,
    });
  }

  function __elQueueMicrotask(line: number | null, cb: () => void) {
    pushStack("queueMicrotask(cb)", "sync", line);
    enqueueMicrotask("queueMicrotask callback", "microtask", cb);
    snapshot("Queued callback into the Microtask Queue.", {
      phase: "sync",
      line,
      highlightZone: "microtasks",
    });
    popStack();
  }

  function __elRunAsync(
    name: string,
    fnLine: number | null,
    genFn: () => Generator<unknown, unknown, unknown>,
  ): SimPromise {
    const gen = genFn();
    return new SimPromise((resolve, reject) => {
      function step(
        method: "next" | "throw",
        arg: unknown,
        resumed: boolean,
      ) {
        let result: IteratorResult<unknown, unknown>;
        try {
          result = gen[method](arg);
        } catch (err) {
          popStack();
          reject(err);
          return;
        }

        if (result.done) {
          snapshot(`Async ${name}() finished and returned.`, {
            phase: resumed ? "micro" : "sync",
            line: fnLine,
            highlightZone: "stack",
          });
          popStack();
          resolve(result.value);
          return;
        }

        const awaited = SimPromise.resolve(result.value);
        popStack();
        awaited.then(
          (val) => {
            pushStack(`${name}() [resumed]`, "micro", fnLine);
            snapshot(
              `Dequeued microtask: resuming ${name}() after await.`,
              {
                phase: "micro",
                line: fnLine,
                highlightZone: "stack",
              },
            );
            step("next", val, true);
          },
          (err) => {
            pushStack(`${name}() [rejected]`, "micro", fnLine);
            step("throw", err, true);
          },
          { label: `${name}() [after await]`, kind: "await" },
        );
        snapshot(
          `Hit await inside ${name}(): popped frame and queued continuation as a microtask.`,
          {
            phase: resumed ? "micro" : "sync",
            line: fnLine,
            highlightZone: "microtasks",
          },
        );
      }

      pushStack(`${name}()`, "sync", fnLine);
      snapshot(
        `Called async function ${name}(), pushing it onto the Call Stack.`,
        {
          phase: "sync",
          line: fnLine,
          highlightZone: "stack",
        },
      );
      step("next", undefined, false);
    });
  }

  const transformed = transformSource(source);

  const runner = new Function(
    "__elLog",
    "__elSetTimeout",
    "__elQueueMicrotask",
    "__elRunAsync",
    "Promise",
    "console",
    `"use strict";\n${transformed}`,
  );

  const shimConsole = {
    log: (...args: unknown[]) => __elLog(null, ...args),
    info: (...args: unknown[]) => __elLog(null, ...args),
    warn: (...args: unknown[]) => __elLog(null, ...args),
    error: (...args: unknown[]) => __elLog(null, ...args),
  };

  snapshot("Click Next Step or Auto Play to trace your code step by step.", {
    phase: "sync",
  });

  pushStack("<global>", "sync", 1);
  snapshot(
    "Created Global Execution Context and pushed <global> onto the Call Stack.",
    {
      phase: "sync",
      line: 1,
      highlightZone: "stack",
    },
  );

  runner(
    __elLog,
    __elSetTimeout,
    __elQueueMicrotask,
    __elRunAsync,
    SimPromise,
    shimConsole,
  );

  popStack();
  snapshot("Synchronous code finished; <global> popped off the Call Stack.", {
    phase: "sync",
    highlightZone: "stack",
  });

  macrotasks.sort((a, b) => a.delay - b.delay || a.id - b.id);
  if (webApis.length > 0) {
    webApis.length = 0;
    snapshot("Timer(s) expired in Web APIs and moved to the Macrotask Queue.", {
      phase: "macro",
      highlightZone: "macrotasks",
    });
  }

  let loopGuard = 0;
  while (microtasks.length > 0 || macrotasks.length > 0) {
    /* v8 ignore next 3 -- snapshot() caps recorded steps at MAX_STEPS first */
    if (++loopGuard > MAX_STEPS) {
      throw new Error("Event loop exceeded maximum iterations.");
    }

    if (microtasks.length > 0) {
      const task = microtasks.shift()!;
      if (task.kind === "await") {
        task.fn();
      } else {
        pushStack(task.label, "micro", null);
        snapshot(
          `Event Loop drained microtask "${task.label}" onto the Call Stack.`,
          {
            phase: "micro",
            highlightZone: "microtasks",
          },
        );
        task.fn();
        popStack();
        snapshot(`Finished microtask "${task.label}".`, {
          phase: "micro",
          highlightZone: "stack",
        });
      }
      continue;
    }

    /* v8 ignore next -- loop condition ensures macrotasks is non-empty when microtasks is empty */
    if (macrotasks.length > 0) {
      const task = macrotasks.shift()!;
      pushStack(task.label, "macro", task.line);
      snapshot(
        `Microtask Queue is empty! Event Loop picked macrotask "${task.label}".`,
        {
          phase: "macro",
          line: task.line,
          highlightZone: "macrotasks",
        },
      );
      if (typeof task.fn === "function") {
        (task.fn as () => void)();
      }
      popStack();
      snapshot(`Finished macrotask "${task.label}".`, {
        phase: "macro",
        highlightZone: "stack",
      });

      if (webApis.length > 0) {
        macrotasks.sort((a, b) => a.delay - b.delay || a.id - b.id);
        webApis.length = 0;
      }
    }
  }

  snapshot(
    `Execution complete! Final console output: ${consoleLogs.length ? consoleLogs.join(" → ") : "(none)"}`,
    {
      phase: "done",
      highlightZone: "console",
    },
  );

  return recorded;
}
