// src/host/index.ts
import { mkdir as mkdir3, writeFile as writeFile2 } from "node:fs/promises";
import path4 from "node:path";

// node_modules/.pnpm/@deepseek-ai+cosmokit@1.9.0/node_modules/@deepseek-ai/cosmokit/lib/index.js
function isNullable(value) {
  return value === null || value === void 0;
}
function isPlainObject(data) {
  return data && typeof data === "object" && !Array.isArray(data);
}
function filterKeys(object, filter) {
  return Object.fromEntries(Object.entries(object).filter(([key, value]) => filter(key, value)));
}
function mapValues(object, transform) {
  return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value, key)]));
}
function pick(source, keys, forced) {
  if (!keys) return { ...source };
  const result = {};
  for (const key of keys) if (forced || source[key] !== void 0) result[key] = source[key];
  return result;
}
var write = /* @__PURE__ */ Symbol.for("cosmokit.volatile.write");
function snapshot(value, ancestors = /* @__PURE__ */ new Set()) {
  if (typeof value === "function") throw new TypeError("volatile config cannot contain functions");
  if (value === null || typeof value !== "object") return value;
  if (ancestors.has(value)) throw new TypeError("volatile config cannot contain cycles");
  ancestors.add(value);
  try {
    if (Array.isArray(value)) return Object.freeze(value.map((item) => snapshot(item, ancestors)));
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("volatile config objects must be plain objects or arrays");
    return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item, ancestors)])));
  } finally {
    ancestors.delete(value);
  }
}
function createVolatile(value) {
  let current = snapshot(value);
  return Object.freeze({
    get: () => current,
    [write]: (value2) => {
      current = value2;
    }
  });
}
function isVolatile(value) {
  return typeof value === "object" && value !== null && write in value;
}
function is(type, value) {
  if (arguments.length === 1) return (value2) => is(type, value2);
  return type in globalThis && value instanceof globalThis[type] || Object.prototype.toString.call(value).slice(8, -1) === type;
}
function isArrayBufferLike(value) {
  return is("ArrayBuffer", value) || is("SharedArrayBuffer", value);
}
function isArrayBufferSource(value) {
  return isArrayBufferLike(value) || ArrayBuffer.isView(value);
}
var Binary;
(function(Binary2) {
  Binary2.is = isArrayBufferLike;
  Binary2.isSource = isArrayBufferSource;
  function fromSource(source) {
    if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
    else return source;
  }
  Binary2.fromSource = fromSource;
  function toBase64(source) {
    source = fromSource(source);
    if (typeof Buffer !== "undefined") return Buffer.from(source).toString("base64");
    let binary = "";
    const bytes = new Uint8Array(source);
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  Binary2.toBase64 = toBase64;
  function fromBase64(source) {
    if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "base64"));
    return Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
  }
  Binary2.fromBase64 = fromBase64;
  function toHex(source) {
    source = fromSource(source);
    if (typeof Buffer !== "undefined") return Buffer.from(source).toString("hex");
    return Array.from(new Uint8Array(source), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  Binary2.toHex = toHex;
  function fromHex(source) {
    if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "hex"));
    const hex = source.length % 2 === 0 ? source : source.slice(0, source.length - 1);
    const buffer = [];
    for (let i = 0; i < hex.length; i += 2) buffer.push(parseInt(`${hex[i]}${hex[i + 1]}`, 16));
    return Uint8Array.from(buffer).buffer;
  }
  Binary2.fromHex = fromHex;
})(Binary || (Binary = {}));
var base64ToArrayBuffer = Binary.fromBase64;
var arrayBufferToBase64 = Binary.toBase64;
var hexToArrayBuffer = Binary.fromHex;
var arrayBufferToHex = Binary.toHex;
function clone(source, refs = /* @__PURE__ */ new Map()) {
  if (!source || typeof source !== "object") return source;
  if (is("Date", source)) return new Date(source.valueOf());
  if (is("RegExp", source)) return new RegExp(source.source, source.flags);
  if (isArrayBufferLike(source)) return source.slice(0);
  if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
  const cached = refs.get(source);
  if (cached) return cached;
  if (Array.isArray(source)) {
    const result2 = [];
    refs.set(source, result2);
    source.forEach((value, index) => {
      result2[index] = Reflect.apply(clone, null, [value, refs]);
    });
    return result2;
  }
  const result = Object.create(Object.getPrototypeOf(source));
  refs.set(source, result);
  for (const key of Reflect.ownKeys(source)) {
    const descriptor = { ...Reflect.getOwnPropertyDescriptor(source, key) };
    if ("value" in descriptor) descriptor.value = Reflect.apply(clone, null, [descriptor.value, refs]);
    Reflect.defineProperty(result, key, descriptor);
  }
  return result;
}
function deepEqual(a, b, strict) {
  const ancestors = /* @__PURE__ */ new Set();
  function compare(a2, b2) {
    if (a2 === b2) return true;
    if (isVolatile(a2) || isVolatile(b2)) return isVolatile(a2) && isVolatile(b2);
    if (!strict && isNullable(a2) && isNullable(b2)) return true;
    if (typeof a2 !== typeof b2 || typeof a2 !== "object" || !a2 || !b2) return false;
    if (ancestors.has(a2)) return false;
    function check(test, then) {
      return test(a2) ? test(b2) ? then(a2, b2) : false : test(b2) ? false : void 0;
    }
    ancestors.add(a2);
    try {
      return check(Array.isArray, (a3, b3) => {
        if (a3.length !== b3.length) return false;
        for (let index = 0; index < a3.length; index++) if (!compare(a3[index], b3[index])) return false;
        return true;
      }) ?? check(is("Date"), (a3, b3) => a3.valueOf() === b3.valueOf()) ?? check(is("URL"), (a3, b3) => a3.href === b3.href) ?? check(is("RegExp"), (a3, b3) => a3.source === b3.source && a3.flags === b3.flags) ?? check(isArrayBufferLike, (a3, b3) => {
        if (a3.byteLength !== b3.byteLength) return false;
        const viewA = new Uint8Array(a3);
        const viewB = new Uint8Array(b3);
        for (let i = 0; i < viewA.length; i++) if (viewA[i] !== viewB[i]) return false;
        return true;
      }) ?? ((!strict || [a2, b2].every((value) => Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) && Object.keys({
        ...a2,
        ...b2
      }).every((key) => compare(a2[key], b2[key])));
    } finally {
      ancestors.delete(a2);
    }
  }
  return compare(a, b);
}
var Time;
(function(Time2) {
  Time2.millisecond = 1;
  Time2.second = 1e3;
  Time2.minute = Time2.second * 60;
  Time2.hour = Time2.minute * 60;
  Time2.day = Time2.hour * 24;
  Time2.week = Time2.day * 7;
  let timezoneOffset = (/* @__PURE__ */ new Date()).getTimezoneOffset();
  function setTimezoneOffset(offset) {
    timezoneOffset = offset;
  }
  Time2.setTimezoneOffset = setTimezoneOffset;
  function getTimezoneOffset() {
    return timezoneOffset;
  }
  Time2.getTimezoneOffset = getTimezoneOffset;
  function getDateNumber(date2 = /* @__PURE__ */ new Date(), offset) {
    if (typeof date2 === "number") date2 = new Date(date2);
    if (offset === void 0) offset = timezoneOffset;
    return Math.floor((date2.valueOf() / Time2.minute - offset) / 1440);
  }
  Time2.getDateNumber = getDateNumber;
  function fromDateNumber(value, offset) {
    const date2 = new Date(value * Time2.day);
    if (offset === void 0) offset = timezoneOffset;
    return new Date(+date2 + offset * Time2.minute);
  }
  Time2.fromDateNumber = fromDateNumber;
  const numeric2 = /\d+(?:\.\d+)?/.source;
  const timeRegExp = new RegExp(`^${[
    "w(?:eek(?:s)?)?",
    "d(?:ay(?:s)?)?",
    "h(?:our(?:s)?)?",
    "m(?:in(?:ute)?(?:s)?)?",
    "s(?:ec(?:ond)?(?:s)?)?"
  ].map((unit) => `(${numeric2}${unit})?`).join("")}$`);
  function parseTime(source) {
    const capture = timeRegExp.exec(source);
    if (!capture) return 0;
    return (parseFloat(capture[1]) * Time2.week || 0) + (parseFloat(capture[2]) * Time2.day || 0) + (parseFloat(capture[3]) * Time2.hour || 0) + (parseFloat(capture[4]) * Time2.minute || 0) + (parseFloat(capture[5]) * Time2.second || 0);
  }
  Time2.parseTime = parseTime;
  function parseDate(date2) {
    const parsed = parseTime(date2);
    if (parsed) date2 = Date.now() + parsed;
    else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(date2)) date2 = `${(/* @__PURE__ */ new Date()).toLocaleDateString()}-${date2}`;
    else if (/^\d{1,2}-\d{1,2}-\d{1,2}(:\d{1,2}){1,2}$/.test(date2)) date2 = `${(/* @__PURE__ */ new Date()).getFullYear()}-${date2}`;
    return date2 ? new Date(date2) : /* @__PURE__ */ new Date();
  }
  Time2.parseDate = parseDate;
  function format(ms) {
    const abs = Math.abs(ms);
    if (abs >= Time2.day - Time2.hour / 2) return Math.round(ms / Time2.day) + "d";
    else if (abs >= Time2.hour - Time2.minute / 2) return Math.round(ms / Time2.hour) + "h";
    else if (abs >= Time2.minute - Time2.second / 2) return Math.round(ms / Time2.minute) + "m";
    else if (abs >= Time2.second) return Math.round(ms / Time2.second) + "s";
    return ms + "ms";
  }
  Time2.format = format;
  function toDigits(source, length = 2) {
    return source.toString().padStart(length, "0");
  }
  Time2.toDigits = toDigits;
  function template(template2, time = /* @__PURE__ */ new Date()) {
    return template2.replace("yyyy", time.getFullYear().toString()).replace("yy", time.getFullYear().toString().slice(2)).replace("MM", toDigits(time.getMonth() + 1)).replace("dd", toDigits(time.getDate())).replace("hh", toDigits(time.getHours())).replace("mm", toDigits(time.getMinutes())).replace("ss", toDigits(time.getSeconds())).replace("SSS", toDigits(time.getMilliseconds(), 3));
  }
  Time2.template = template;
})(Time || (Time = {}));

// node_modules/.pnpm/@deepseek-ai+schemastery@3.19.0/node_modules/@deepseek-ai/schemastery/lib/index.mjs
var kSchema = /* @__PURE__ */ Symbol.for("schemastery");
var kValidationError = /* @__PURE__ */ Symbol.for("ValidationError");
globalThis.__schemastery_index__ ??= 0;
globalThis.__schemastery_refs__ = void 0;
var ValidationError = class extends TypeError {
  options;
  name = "ValidationError";
  constructor(message, options) {
    let prefix = "$";
    for (const segment of options.path || []) if (typeof segment === "string") prefix += "." + segment;
    else if (typeof segment === "number") prefix += "[" + segment + "]";
    else if (typeof segment === "symbol") prefix += `[Symbol(${segment.toString()})]`;
    if (prefix.startsWith(".")) prefix = prefix.slice(1);
    super((prefix === "$" ? "" : `${prefix} `) + message);
    this.options = options;
  }
  static is(error) {
    return !!error?.[kValidationError];
  }
};
Object.defineProperty(ValidationError.prototype, kValidationError, { value: true });
var Schema = function(options) {
  const schema = function(data, options2 = {}) {
    return Schema.resolve(data, schema, options2)[0];
  };
  if (options.refs) {
    const refs = mapValues(options.refs, (options2) => new Schema(options2));
    const getRef = (uid) => refs[uid];
    for (const key in refs) {
      const options2 = refs[key];
      options2.sKey = getRef(options2.sKey);
      options2.inner = getRef(options2.inner);
      options2.list = options2.list && options2.list.map(getRef);
      options2.dict = options2.dict && mapValues(options2.dict, getRef);
    }
    return refs[options.uid];
  }
  Object.assign(schema, options);
  if (typeof schema.callback === "string") try {
    schema.callback = new Function("return " + schema.callback)();
  } catch {
  }
  Object.defineProperty(schema, "uid", { value: globalThis.__schemastery_index__++ });
  Object.setPrototypeOf(schema, Schema.prototype);
  schema.meta ||= {};
  schema.toString = schema.toString.bind(schema);
  return schema;
};
Schema.prototype = Object.create(Function.prototype);
Schema.prototype[kSchema] = true;
Object.defineProperty(Schema.prototype, "~standard", { get() {
  return {
    version: 1,
    vendor: "schemastery",
    validate: (value) => {
      try {
        return { value: Schema.resolve(value, this, {})[0] };
      } catch (error) {
        if (ValidationError.is(error)) return { issues: [{
          message: error.message,
          path: error.options.path
        }] };
        throw error;
      }
    }
  };
} });
Schema.ValidationError = ValidationError;
Schema.prototype.toJSON = function toJSON() {
  if (globalThis.__schemastery_refs__) {
    globalThis.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }));
    return this.uid;
  }
  globalThis.__schemastery_refs__ = { [this.uid]: { ...this } };
  globalThis.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }));
  const result = {
    uid: this.uid,
    refs: globalThis.__schemastery_refs__
  };
  globalThis.__schemastery_refs__ = void 0;
  return result;
};
Schema.prototype.set = function set(key, value) {
  this.dict[key] = value;
  return this;
};
Schema.prototype.push = function push(value) {
  this.list.push(value);
  return this;
};
function mergeDesc(original, messages) {
  const result = typeof original === "string" ? { "": original } : { ...original };
  for (const locale in messages) {
    const value = messages[locale];
    if (value?.$description || value?.$desc) result[locale] = value.$description || value.$desc;
    else if (typeof value === "string") result[locale] = value;
  }
  return result;
}
function getInner(value) {
  return value?.$value ?? value?.$inner;
}
function extractKeys(data) {
  return filterKeys(data ?? {}, (key) => !key.startsWith("$"));
}
Schema.prototype.i18n = function i18n(messages) {
  const schema = Schema(this);
  const desc = mergeDesc(schema.meta.description, messages);
  if (Object.keys(desc).length) schema.meta.description = desc;
  if (schema.dict) schema.dict = mapValues(schema.dict, (inner, key) => {
    return inner.i18n(mapValues(messages, (data) => getInner(data)?.[key] ?? data?.[key]));
  });
  if (schema.list) schema.list = schema.list.map((inner, index) => {
    return inner.i18n(mapValues(messages, (data = {}) => {
      if (Array.isArray(getInner(data))) return getInner(data)[index];
      if (Array.isArray(data)) return data[index];
      return extractKeys(data);
    }));
  });
  if (schema.inner) schema.inner = schema.inner.i18n(mapValues(messages, (data) => {
    if (getInner(data)) return getInner(data);
    return extractKeys(data);
  }));
  if (schema.sKey) schema.sKey = schema.sKey.i18n(mapValues(messages, (data) => data?.$key));
  return schema;
};
Schema.prototype.extra = function extra(key, value) {
  const schema = Schema(this);
  schema.meta = {
    ...schema.meta,
    [key]: value
  };
  return schema;
};
for (const key of [
  "required",
  "disabled",
  "collapse",
  "hidden",
  "loose"
]) Object.assign(Schema.prototype, { [key](value = true) {
  const schema = Schema(this);
  schema.meta = {
    ...schema.meta,
    [key]: value
  };
  return schema;
} });
Schema.prototype.deprecated = function deprecated() {
  const schema = Schema(this);
  schema.meta.badges ||= [];
  schema.meta.badges.push({
    text: "deprecated",
    type: "danger"
  });
  return schema;
};
Schema.prototype.experimental = function experimental() {
  const schema = Schema(this);
  schema.meta.badges ||= [];
  schema.meta.badges.push({
    text: "experimental",
    type: "warning"
  });
  return schema;
};
Schema.prototype.pattern = function pattern(regexp) {
  const schema = Schema(this);
  const pattern2 = pick(regexp, ["source", "flags"]);
  schema.meta = {
    ...schema.meta,
    pattern: pattern2
  };
  return schema;
};
Schema.prototype.simplify = function simplify(value) {
  if (isVolatile(value)) value = value.get();
  if (deepEqual(value, this.meta.default, this.type === "dict")) return null;
  if (isNullable(value)) return value;
  if (this.type === "object" || this.type === "dict") {
    const result = {};
    for (const key in value) {
      const item = (this.type === "object" ? this.dict[key] : this.inner)?.simplify(value[key]);
      if (this.type === "dict" || !isNullable(item)) result[key] = item;
    }
    if (deepEqual(result, this.meta.default, this.type === "dict")) return null;
    return result;
  } else if (this.type === "array" || this.type === "tuple") {
    const result = [];
    value.forEach((value2, index) => {
      const schema = this.type === "array" ? this.inner : this.list[index];
      const item = schema ? schema.simplify(value2) : value2;
      result.push(item);
    });
    return result;
  } else if (this.type === "intersect") {
    const result = {};
    for (const item of this.list) Object.assign(result, item.simplify(value));
    return result;
  } else if (this.type === "union") for (const schema of this.list) try {
    Schema.resolve(value, schema, {});
    return schema.simplify(value);
  } catch {
  }
  return value;
};
Schema.prototype.toString = function toString(inline) {
  return formatters[this.type]?.(this, inline) ?? `Schema<${this.type}>`;
};
Schema.prototype.role = function role(role, extra2) {
  const schema = Schema(this);
  schema.meta = {
    ...schema.meta,
    role,
    extra: extra2
  };
  return schema;
};
for (const key of [
  "default",
  "link",
  "comment",
  "description",
  "max",
  "min",
  "step"
]) Object.assign(Schema.prototype, { [key](value) {
  const schema = Schema(this);
  schema.meta = {
    ...schema.meta,
    [key]: value
  };
  return schema;
} });
Schema.prototype.volatile = function volatile() {
  if (this.meta.volatile) throw new TypeError("volatile schema is already wrapped");
  return this.extra("volatile", true);
};
var resolvers = {};
var checkedVolatile = /* @__PURE__ */ Symbol("checked-volatile-schema");
function validateVolatileSchema(schema, path5 = [], blocked = false, seen = /* @__PURE__ */ new Map()) {
  const states = seen.get(schema) ?? /* @__PURE__ */ new Set();
  if (states.has(blocked)) return;
  states.add(blocked);
  seen.set(schema, states);
  if (schema.meta?.volatile && blocked) throw new ValidationError("volatile fields require a fixed object path without an enclosing volatile field", { path: path5 });
  const nested = blocked || !!schema.meta?.volatile;
  if (schema.dict) for (const [key, child] of Object.entries(schema.dict)) validateVolatileSchema(child, [...path5, key], nested, seen);
  if (schema.sKey) validateVolatileSchema(schema.sKey, [...path5, "<key>"], true, seen);
  if (schema.inner && (schema.type !== "lazy" || schema.inner[kSchema])) validateVolatileSchema(schema.inner, [...path5, "*"], true, seen);
  if (schema.list) for (let index = 0; index < schema.list.length; index++) validateVolatileSchema(schema.list[index], [...path5, String(index)], true, seen);
}
Schema.extend = function extend(type, resolve2) {
  resolvers[type] = resolve2;
};
Schema.resolve = function resolve(data, schema, options = {}, strict = false) {
  if (!schema) return [data];
  if (!options[checkedVolatile]) {
    validateVolatileSchema(schema, options.path);
    options = {
      ...options,
      [checkedVolatile]: true
    };
  }
  if (schema.meta?.volatile) {
    const inner = Schema(schema);
    inner.meta = {
      ...schema.meta,
      volatile: false
    };
    const [value, adapted] = Schema.resolve(data, inner, options, strict);
    try {
      return [createVolatile(value), adapted];
    } catch (error) {
      throw new ValidationError(error instanceof Error ? error.message : String(error), options);
    }
  }
  if (options.ignore?.(data, schema)) return [data];
  if (isNullable(data) && schema.type !== "lazy") {
    if (schema.meta.required) throw new ValidationError(`missing required value`, options);
    let current = schema;
    let fallback = schema.meta.default;
    while (current?.type === "intersect" && isNullable(fallback)) {
      current = current.list[0];
      fallback = current?.meta.default;
    }
    if (isNullable(fallback)) return [data];
    data = clone(fallback);
  }
  const callback = resolvers[schema.type];
  if (!callback) throw new ValidationError(`unsupported type "${schema.type}"`, options);
  try {
    return callback(data, schema, options, strict);
  } catch (error) {
    if (!schema.meta.loose) throw error;
    return [schema.meta.default];
  }
};
Schema.from = function from(source) {
  if (isNullable(source)) return Schema.any();
  else if ([
    "string",
    "number",
    "boolean"
  ].includes(typeof source)) return Schema.const(source).required();
  else if (source[kSchema]) return source;
  else if (typeof source === "function") switch (source) {
    case String:
      return Schema.string().required();
    case Number:
      return Schema.number().required();
    case Boolean:
      return Schema.boolean().required();
    case Function:
      return Schema.function().required();
    default:
      return Schema.is(source).required();
  }
  else throw new TypeError(`cannot infer schema from ${source}`);
};
Schema.lazy = function lazy(builder) {
  const toJSON2 = () => {
    if (!schema.inner[kSchema]) {
      schema.inner = schema.builder();
      schema.inner.meta = {
        ...schema.meta,
        ...schema.inner.meta
      };
    }
    return schema.inner.toJSON();
  };
  const schema = new Schema({
    type: "lazy",
    builder,
    inner: { toJSON: toJSON2 }
  });
  return schema;
};
Schema.natural = function natural() {
  return Schema.number().step(1).min(0);
};
Schema.percent = function percent() {
  return Schema.number().step(0.01).min(0).max(1).role("slider");
};
Schema.date = function date() {
  return Schema.union([Schema.is(Date), Schema.transform(Schema.string().role("datetime"), (value, options) => {
    const date2 = new Date(value);
    if (isNaN(+date2)) throw new ValidationError(`invalid date "${value}"`, options);
    return date2;
  }, true)]);
};
Schema.regExp = function regExp(flag = "") {
  return Schema.union([Schema.is(RegExp), Schema.transform(Schema.string().role("regexp", { flag }), (value, options) => {
    try {
      return new RegExp(value, flag);
    } catch (e) {
      throw new ValidationError(e.message, options);
    }
  }, true)]);
};
Schema.arrayBuffer = function arrayBuffer(encoding) {
  return Schema.union([
    Schema.is(ArrayBuffer),
    Schema.is(SharedArrayBuffer),
    Schema.transform(Schema.any(), (value, options) => {
      if (Binary.isSource(value)) return Binary.fromSource(value);
      throw new ValidationError(`expected ArrayBufferSource but got ${value}`, options);
    }, true),
    ...encoding ? [Schema.transform(Schema.string(), (value, options) => {
      try {
        return encoding === "base64" ? Binary.fromBase64(value) : Binary.fromHex(value);
      } catch (e) {
        throw new ValidationError(e.message, options);
      }
    }, true)] : []
  ]);
};
Schema.extend("lazy", (data, schema, options, strict) => {
  if (!schema.inner[kSchema]) {
    schema.inner = schema.builder();
    schema.inner.meta = {
      ...schema.meta,
      ...schema.inner.meta
    };
    validateVolatileSchema(schema.inner, options.path, true);
  }
  return Schema.resolve(data, schema.inner, options, strict);
});
Schema.extend("any", (data) => {
  return [data];
});
Schema.extend("never", (data, _, options) => {
  throw new ValidationError(`expected nullable but got ${data}`, options);
});
Schema.extend("const", (data, { value }, options) => {
  if (deepEqual(data, value)) return [value];
  throw new ValidationError(`expected ${value} but got ${data}`, options);
});
function checkWithinRange(data, meta, description, options, skipMin = false) {
  const { max = Infinity, min = -Infinity } = meta;
  if (data > max) throw new ValidationError(`expected ${description} <= ${max} but got ${data}`, options);
  if (data < min && !skipMin) throw new ValidationError(`expected ${description} >= ${min} but got ${data}`, options);
}
Schema.extend("string", (data, { meta }, options) => {
  if (typeof data !== "string") throw new ValidationError(`expected string but got ${data}`, options);
  if (meta.pattern) {
    const regexp = new RegExp(meta.pattern.source, meta.pattern.flags);
    if (!regexp.test(data)) throw new ValidationError(`expect string to match regexp ${regexp}`, options);
  }
  checkWithinRange(data.length, meta, "string length", options);
  return [data];
});
function decimalShift(data, digits) {
  const str = data.toString();
  if (str.includes("e")) return data * Math.pow(10, digits);
  const index = str.indexOf(".");
  if (index === -1) return data * Math.pow(10, digits);
  const frac = str.slice(index + 1);
  const integer = str.slice(0, index);
  if (frac.length <= digits) return +(integer + frac.padEnd(digits, "0"));
  return +(integer + frac.slice(0, digits) + "." + frac.slice(digits));
}
function isMultipleOf(data, min, step) {
  step = Math.abs(step);
  if (!/^\d+\.\d+$/.test(step.toString())) return (data - min) % step === 0;
  const index = step.toString().indexOf(".");
  const digits = step.toString().slice(index + 1).length;
  return Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(step, digits) === 0;
}
Schema.extend("number", (data, { meta }, options) => {
  if (typeof data !== "number") throw new ValidationError(`expected number but got ${data}`, options);
  checkWithinRange(data, meta, "number", options);
  const { step } = meta;
  if (step && !isMultipleOf(data, meta.min ?? 0, step)) throw new ValidationError(`expected number multiple of ${step} but got ${data}`, options);
  return [data];
});
Schema.extend("boolean", (data, _, options) => {
  if (typeof data === "boolean") return [data];
  throw new ValidationError(`expected boolean but got ${data}`, options);
});
Schema.extend("bitset", (data, { bits, meta }, options) => {
  let value = 0, keys = [];
  if (typeof data === "number") {
    value = data;
    for (const key in bits) if (data & bits[key]) keys.push(key);
  } else if (Array.isArray(data)) {
    keys = data;
    for (const key of keys) {
      if (typeof key !== "string") throw new ValidationError(`expected string but got ${key}`, options);
      if (key in bits) value |= bits[key];
    }
  } else throw new ValidationError(`expected number or array but got ${data}`, options);
  if (value === meta.default) return [value];
  return [value, keys];
});
Schema.extend("function", (data, _, options) => {
  if (typeof data === "function") return [data];
  throw new ValidationError(`expected function but got ${data}`, options);
});
Schema.extend("is", (data, { constructor }, options) => {
  if (typeof constructor === "function") {
    if (data instanceof constructor) return [data];
    throw new ValidationError(`expected ${constructor.name} but got ${data}`, options);
  } else {
    if (isNullable(data)) throw new ValidationError(`expected ${constructor} but got ${data}`, options);
    let prototype = Object.getPrototypeOf(data);
    while (prototype) {
      if (prototype.constructor?.name === constructor) return [data];
      prototype = Object.getPrototypeOf(prototype);
    }
    throw new ValidationError(`expected ${constructor} but got ${data}`, options);
  }
});
function property(data, key, schema, options) {
  try {
    const [value, adapted] = Schema.resolve(data[key], schema, {
      ...options,
      path: [...options.path || [], key]
    });
    if (adapted !== void 0) data[key] = adapted;
    return value;
  } catch (e) {
    if (!options?.autofix) throw e;
    delete data[key];
    return schema.meta.volatile ? createVolatile(schema.meta.default) : schema.meta.default;
  }
}
Schema.extend("array", (data, { inner, meta }, options) => {
  if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
  checkWithinRange(data.length, meta, "array length", options, !isNullable(inner.meta.default));
  return [data.map((_, index) => property(data, index, inner, options))];
});
Schema.extend("dict", (data, { inner, sKey }, options, strict) => {
  if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
  const result = {};
  for (const key in data) {
    let rKey;
    try {
      rKey = Schema.resolve(key, sKey, options)[0];
    } catch (error) {
      if (strict) continue;
      throw error;
    }
    result[rKey] = property(data, key, inner, options);
    data[rKey] = data[key];
    if (key !== rKey) delete data[key];
  }
  return [result];
});
Schema.extend("tuple", (data, { list }, options, strict) => {
  if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
  const result = list.map((inner, index) => property(data, index, inner, options));
  if (strict) return [result];
  result.push(...data.slice(list.length));
  return [result];
});
function merge(result, data) {
  for (const key in data) {
    if (key in result) continue;
    result[key] = data[key];
  }
}
Schema.extend("object", (data, { dict }, options, strict) => {
  if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
  const result = {};
  for (const key in dict) {
    const value = property(data, key, dict[key], options);
    if (!isNullable(value) || key in data) result[key] = value;
  }
  if (!strict) merge(result, data);
  return [result];
});
Schema.extend("union", (data, { list, toString: toString2 }, options, strict) => {
  const messages = [];
  for (const inner of list) try {
    return Schema.resolve(data, inner, options, strict);
  } catch (error) {
    messages.push(error);
  }
  throw new ValidationError(`expected ${toString2()} but got ${JSON.stringify(data)}`, options);
});
Schema.extend("intersect", (data, { list, toString: toString2 }, options, strict) => {
  if (!list.length) return [data];
  let result;
  for (const inner of list) {
    const value = Schema.resolve(data, inner, options, true)[0];
    if (isNullable(value)) continue;
    if (isNullable(result)) result = value;
    else if (typeof result !== typeof value) throw new ValidationError(`expected ${toString2()} but got ${JSON.stringify(data)}`, options);
    else if (typeof value === "object") merge(result ??= {}, value);
    else if (result !== value) throw new ValidationError(`expected ${toString2()} but got ${JSON.stringify(data)}`, options);
  }
  if (!strict && isPlainObject(data)) merge(result, data);
  return [result];
});
Schema.extend("transform", (data, { inner, callback, preserve }, options) => {
  const [result, adapted = data] = Schema.resolve(data, inner, options, true);
  if (preserve) return [callback(result)];
  else return [callback(result), callback(adapted)];
});
var formatters = {};
function defineMethod(name, keys, format) {
  formatters[name] = format;
  Object.assign(Schema, { [name](...args) {
    const schema = new Schema({ type: name });
    keys.forEach((key, index) => {
      switch (key) {
        case "sKey":
          schema.sKey = args[index] ?? Schema.string();
          break;
        case "inner":
          schema.inner = Schema.from(args[index]);
          break;
        case "list":
          schema.list = args[index].map(Schema.from);
          break;
        case "dict":
          schema.dict = mapValues(args[index], Schema.from);
          break;
        case "bits":
          schema.bits = {};
          for (const key2 in args[index]) {
            if (typeof args[index][key2] !== "number") continue;
            schema.bits[key2] = args[index][key2];
          }
          break;
        case "callback": {
          const callback = schema.callback = args[index];
          callback["toJSON"] ||= () => callback.toString();
          break;
        }
        case "constructor": {
          const constructor = schema.constructor = args[index];
          if (typeof constructor === "function") constructor["toJSON"] ||= () => constructor["name"];
          break;
        }
        default:
          schema[key] = args[index];
      }
    });
    if (name === "object" || name === "dict") schema.meta.default = {};
    else if (name === "array" || name === "tuple") schema.meta.default = [];
    else if (name === "bitset") schema.meta.default = 0;
    return schema;
  } });
}
defineMethod("is", ["constructor"], ({ constructor }) => {
  if (typeof constructor === "function") return constructor.name;
  else return constructor;
});
defineMethod("any", [], () => "any");
defineMethod("never", [], () => "never");
defineMethod("const", ["value"], ({ value }) => typeof value === "string" ? JSON.stringify(value) : value);
defineMethod("string", [], () => "string");
defineMethod("number", [], () => "number");
defineMethod("boolean", [], () => "boolean");
defineMethod("bitset", ["bits"], () => "bitset");
defineMethod("function", [], () => "function");
defineMethod("array", ["inner"], ({ inner }) => `${inner.toString(true)}[]`);
defineMethod("dict", ["inner", "sKey"], ({ inner, sKey }) => `{ [key: ${sKey.toString()}]: ${inner.toString()} }`);
defineMethod("tuple", ["list"], ({ list }) => `[${list.map((inner) => inner.toString()).join(", ")}]`);
defineMethod("object", ["dict"], ({ dict }) => {
  if (Object.keys(dict).length === 0) return "{}";
  return `{ ${Object.entries(dict).map(([key, inner]) => {
    return `${key}${inner.meta.required ? "" : "?"}: ${inner.toString()}`;
  }).join(", ")} }`;
});
defineMethod("union", ["list"], ({ list }, inline) => {
  const result = list.map(({ toString: format }) => format()).join(" | ");
  return inline ? `(${result})` : result;
});
defineMethod("intersect", ["list"], ({ list }) => {
  return `${list.map((inner) => inner.toString(true)).join(" & ")}`;
});
defineMethod("transform", [
  "inner",
  "callback",
  "preserve"
], ({ inner }, isInner) => inner.toString(isInner));

// src/host/export.ts
var EXPORT_SCHEMA_VERSION = "1.0.0";
var CSV_FORMULA_PREFIX = /^[\t\r\n ]*[=+\-@]/;
function csvCell(value, text = false) {
  if (value === null || value === void 0) return '""';
  let rendered = String(value);
  if (text && CSV_FORMULA_PREFIX.test(rendered)) rendered = `'${rendered}`;
  return `"${rendered.replaceAll('"', '""')}"`;
}
function csv(rows) {
  return `\uFEFF${rows.map((row) => row.map((cell) => csvCell(cell.value, cell.text)).join(",")).join("\r\n")}\r
`;
}
function numeric(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : "";
}
function dailyCsv(store) {
  const rows = [[
    { value: "date" },
    { value: "provider" },
    { value: "model" },
    { value: "calls" },
    { value: "input_tokens" },
    { value: "cache_read_tokens" },
    { value: "cache_write_tokens" },
    { value: "output_tokens" },
    { value: "total_tokens" },
    { value: "cache_hit_rate" },
    { value: "estimated_cost" },
    { value: "currency" },
    { value: "cost_complete" }
  ]];
  for (const row of store.dailyRows()) {
    rows.push([
      { value: row.day, text: true },
      { value: row.provider, text: true },
      { value: row.model, text: true },
      { value: row.calls },
      { value: row.input },
      { value: row.cacheRead },
      { value: row.cacheWrite },
      { value: row.output },
      { value: row.tokens },
      { value: numeric(row.cacheHitRate) },
      { value: row.cost.complete ? numeric(row.cost.amount) : "" },
      { value: row.cost.complete ? row.cost.currency : "", text: true },
      { value: row.cost.complete }
    ]);
  }
  return csv(rows);
}
function sessionsCsv(store) {
  const rows = [[
    { value: "session_id" },
    { value: "providers" },
    { value: "models" },
    { value: "calls" },
    { value: "input_tokens" },
    { value: "cache_read_tokens" },
    { value: "cache_write_tokens" },
    { value: "output_tokens" },
    { value: "total_tokens" },
    { value: "cache_hit_rate" },
    { value: "estimated_cost" },
    { value: "currency" },
    { value: "cost_complete" },
    { value: "first_at" },
    { value: "last_at" }
  ]];
  for (const row of store.sessionRows()) {
    rows.push([
      { value: row.sessionId, text: true },
      { value: row.providers.join(" | "), text: true },
      { value: row.models.join(" | "), text: true },
      { value: row.calls },
      { value: row.input },
      { value: row.cacheRead },
      { value: row.cacheWrite },
      { value: row.output },
      { value: row.tokens },
      { value: numeric(row.cacheHitRate) },
      { value: row.cost.complete ? numeric(row.cost.amount) : "" },
      { value: row.cost.complete ? row.cost.currency : "", text: true },
      { value: row.cost.complete },
      { value: new Date(row.firstAt).toISOString(), text: true },
      { value: new Date(row.lastAt).toISOString(), text: true }
    ]);
  }
  return csv(rows);
}
function jsonExport(options) {
  const { store } = options;
  const exportedAt = options.exportedAt ?? Date.now();
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date(exportedAt).toISOString(),
    pricing: { catalogUpdatedAt: store.pricingCatalogUpdatedAt() },
    days: store.dailyRows().map((row) => ({
      date: row.day,
      provider: row.provider,
      model: row.model,
      calls: row.calls,
      tokens: { input: row.input, cacheRead: row.cacheRead, cacheWrite: row.cacheWrite, output: row.output, total: row.tokens },
      cacheHitRate: row.cacheHitRate,
      cost: { amount: row.cost.complete ? row.cost.amount : null, currency: row.cost.complete ? row.cost.currency : null, complete: row.cost.complete }
    })),
    sessions: store.sessionRows().map((row) => ({
      sessionId: row.sessionId,
      providers: row.providers,
      models: row.models,
      calls: row.calls,
      tokens: { input: row.input, cacheRead: row.cacheRead, cacheWrite: row.cacheWrite, output: row.output, total: row.tokens },
      cacheHitRate: row.cacheHitRate,
      cost: { amount: row.cost.complete ? row.cost.amount : null, currency: row.cost.complete ? row.cost.currency : null, complete: row.cost.complete },
      firstAt: new Date(row.firstAt).toISOString(),
      lastAt: new Date(row.lastAt).toISOString()
    })),
    budgets: options.budgets,
    accounts: options.accounts.map((account) => ({
      id: account.id,
      displayName: account.displayName,
      mode: account.mode,
      adapter: account.adapter,
      configured: account.configured,
      status: account.status,
      stale: account.stale,
      fetchedAt: account.fetchedAt,
      lastError: account.lastError,
      balance: account.balance ? {
        currency: account.balance.currency,
        total: account.balance.total,
        used: account.balance.used,
        limit: account.balance.limit,
        granted: account.balance.granted,
        toppedUp: account.balance.toppedUp
      } : void 0,
      subscription: account.subscription ? { plan: account.subscription.plan, windows: account.subscription.windows } : void 0
    }))
  };
}

// src/host/panel.ts
var PANEL_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Token \u7528\u91CF\u7EDF\u8BA1</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    background: #0f0f1a;
    color: #e5e7eb;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
    font-size: 14px;
    line-height: 1.5;
    min-height: 100vh;
  }
  .page { max-width: 1080px; margin: 0 auto; padding: 20px 18px 28px; }
  .top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
  .top-right { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
  h1 { font-size: 20px; margin: 0 0 4px; color: #ffffff; }
  .sub { margin: 0; color: #6b7280; font-size: 12px; }
  .range { margin: 0; color: #9ca3af; font-size: 12px; }
  .range span { color: #60a5fa; font-variant-numeric: tabular-nums; }
  button {
    background: #1a1a2e;
    border: 1px solid #2a2a4a;
    color: #e5e7eb;
    border-radius: 8px;
    padding: 7px 16px;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: border-color 120ms ease, color 120ms ease;
  }
  button:hover:not(:disabled) { border-color: #60a5fa; color: #60a5fa; }
  button:disabled { opacity: 0.5; cursor: default; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 12px; margin-bottom: 12px; }
  .card {
    background: #1a1a2e;
    border: 1px solid #2a2a4a;
    border-radius: 10px;
    padding: 12px 14px;
    min-width: 0;
  }
  .label { color: #9ca3af; font-size: 12px; margin-bottom: 6px; }
  .value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
    font-size: clamp(14px, 1.15vw, 20px);
    font-weight: 600;
    color: #f9fafb;
    font-variant-numeric: tabular-nums;
    /* Keep a 9-digit number readable on one line; only break as a last resort. */
    white-space: nowrap;
    overflow-wrap: normal;
    word-break: normal;
  }
  .value.big { font-size: 30px; color: #60a5fa; }
  .section { margin-top: 12px; }
  .section h2 { font-size: 14px; margin: 0 0 10px; color: #e5e7eb; font-weight: 600; }
  .cost-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .note { color: #9ca3af; font-size: 12px; text-align: right; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  thead th {
    text-align: left;
    color: #9ca3af;
    font-weight: 500;
    padding: 8px 10px;
    border-bottom: 1px solid #2a2a4a;
    white-space: nowrap;
  }
  tbody td { padding: 8px 10px; border-bottom: 1px solid rgba(42, 42, 74, 0.6); }
  tbody tr:last-child td { border-bottom: none; }
  td.num, th.num {
    text-align: right;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
    font-variant-numeric: tabular-nums;
  }
  td.name { color: #e5e7eb; font-weight: 500; }
  .empty { text-align: center; color: #6b7280; padding: 18px 10px; }
  .error {
    background: rgba(127, 29, 29, 0.35);
    border: 1px solid #b91c1c;
    color: #fca5a5;
    border-radius: 8px;
    padding: 10px 12px;
    margin-bottom: 12px;
    font-size: 13px;
  }
  footer { margin-top: 18px; color: #6b7280; font-size: 11px; text-align: right; }
  @media (max-width: 640px) {
    .page { padding: 14px 12px; }
    .top { flex-direction: column; }
    .top-right { align-items: flex-start; }
    .note { text-align: left; }
  }
</style>
</head>
<body>
<main class="page">
  <header class="top">
    <div>
      <h1>Token \u7528\u91CF\u7EDF\u8BA1</h1>
      <p class="sub">\u672C\u673A\u6A21\u578B\u8C03\u7528\u6C47\u603B</p>
    </div>
    <div class="top-right">
      <p class="range">\u7EDF\u8BA1\u533A\u95F4\uFF1A<span id="range">\u2014</span></p>
      <button id="refresh" type="button">\u5237\u65B0</button>
    </div>
  </header>

  <div id="error" class="error" role="alert" hidden></div>

  <section class="cards" aria-label="\u6838\u5FC3\u6307\u6807">
    <article class="card"><div class="label">\u603B Tokens</div><div class="value" id="total-tokens">\u2014</div></article>
    <article class="card"><div class="label">\u8C03\u7528\u6B21\u6570</div><div class="value" id="total-calls">\u2014</div></article>
    <article class="card"><div class="label">\u8F93\u5165 Tokens</div><div class="value" id="input-tokens">\u2014</div></article>
    <article class="card"><div class="label">\u8F93\u51FA Tokens</div><div class="value" id="output-tokens">\u2014</div></article>
    <article class="card"><div class="label">\u7F13\u5B58\u8BFB\u53D6</div><div class="value" id="cache-read">\u2014</div></article>
    <article class="card"><div class="label">\u7F13\u5B58\u547D\u4E2D\u7387</div><div class="value" id="cache-hit-rate">\u2014</div></article>
  </section>

  <section class="card" aria-label="\u4F30\u7B97\u8D39\u7528">
    <div class="cost-head">
      <div class="label">\u4F30\u7B97\u8D39\u7528</div>
      <div class="note" id="cost-note">\u2014</div>
    </div>
    <div class="value big" id="cost-amount">\u2014</div>
  </section>

  <section class="card section" aria-label="\u6309 Provider">
    <h2>\u6309 Provider</h2>
    <table>
      <thead>
        <tr>
          <th>Provider</th>
          <th class="num">calls</th>
          <th class="num">tokens</th>
          <th class="num">input</th>
          <th class="num">output</th>
          <th class="num">cacheHitRate</th>
        </tr>
      </thead>
      <tbody id="provider-rows">
        <tr><td colspan="6" class="empty">\u52A0\u8F7D\u4E2D\u2026</td></tr>
      </tbody>
    </table>
  </section>

  <section class="card section" aria-label="\u6309\u65E5">
    <h2>\u6309\u65E5</h2>
    <table>
      <thead>
        <tr>
          <th>day</th>
          <th class="num">tokens</th>
          <th class="num">calls</th>
        </tr>
      </thead>
      <tbody id="daily-rows">
        <tr><td colspan="3" class="empty">\u52A0\u8F7D\u4E2D\u2026</td></tr>
      </tbody>
    </table>
  </section>

  <footer>\u6570\u636E\u6BCF 15 \u79D2\u5237\u65B0 \xB7 \u9875\u9762\u4E0D\u53EF\u89C1\u65F6\u6682\u505C \xB7 \u4EC5\u672C\u673A\u56DE\u73AF\u53EF\u8BFB</footer>
</main>
<script>
(function () {
  'use strict'

  var SUMMARY_URL = '/token-usage-statistic/api/summary?days=7'
  var DAILY_URL = '/token-usage-statistic/api/daily?days=7'
  var BASE_MS = 15000
  var MAX_MS = 5 * 60 * 1000
  var busy = false
  var failures = 0
  var timer = null

  /** Escape one value before it reaches innerHTML. */
  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  /** Grouped integer using a fixed locale so the page never depends on host settings. */
  function num(value) {
    var parsed = typeof value === 'number' ? value : Number(value)
    if (!isFinite(parsed)) return '0'
    return parsed.toLocaleString('en-US')
  }

  /** Cache hit rate as a percentage, or an em dash when unknown. */
  function pct(value) {
    if (typeof value !== 'number' || !isFinite(value)) return '\u2014'
    return value.toFixed(1) + '%'
  }

  /** A cost render as money; a null amount is explicitly unpriced. */
  function money(cost) {
    if (!cost || typeof cost.amount !== 'number' || !isFinite(cost.amount)) return '\u672A\u5B9A\u4EF7'
    var amount = cost.amount.toLocaleString('en-US', { maximumFractionDigits: 4 })
    return cost.currency ? amount + ' ' + cost.currency : amount
  }

  /** Write a text node. textContent never parses HTML, so no escaping is needed. */
  function setText(id, value) {
    var node = document.getElementById(id)
    if (node) node.textContent = value
  }

  function showError(message) {
    var bar = document.getElementById('error')
    if (!bar) return
    bar.textContent = message
    bar.hidden = false
  }

  function clearError() {
    var bar = document.getElementById('error')
    if (!bar) return
    bar.textContent = ''
    bar.hidden = true
  }

  function messageOf(error) {
    if (error && error.message) return error.message
    return String(error)
  }

  async function getJson(url) {
    var response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) {
      throw new Error(url + ' \u8FD4\u56DE HTTP ' + response.status + ' ' + response.statusText)
    }
    return response.json()
  }

  function renderProviders(rows) {
    var target = document.getElementById('provider-rows')
    if (!target) return
    if (!rows || rows.length === 0) {
      target.innerHTML = '<tr><td colspan="6" class="empty">\u6682\u65E0\u6570\u636E</td></tr>'
      return
    }
    target.innerHTML = rows.map(function (row) {
      return '<tr>' +
        '<td class="name">' + esc(row.provider) + '</td>' +
        '<td class="num">' + esc(num(row.calls)) + '</td>' +
        '<td class="num">' + esc(num(row.tokens)) + '</td>' +
        '<td class="num">' + esc(num(row.input)) + '</td>' +
        '<td class="num">' + esc(num(row.output)) + '</td>' +
        '<td class="num">' + esc(pct(row.cacheHitRate)) + '</td>' +
        '</tr>'
    }).join('')
  }

  function renderDaily(payload) {
    var target = document.getElementById('daily-rows')
    if (!target) return
    var rows = payload && payload.days ? payload.days : []
    if (rows.length === 0) {
      target.innerHTML = '<tr><td colspan="3" class="empty">\u6682\u65E0\u6570\u636E</td></tr>'
      return
    }
    target.innerHTML = rows.map(function (row) {
      return '<tr>' +
        '<td class="name">' + esc(row.day) + '</td>' +
        '<td class="num">' + esc(num(row.tokens)) + '</td>' +
        '<td class="num">' + esc(num(row.calls)) + '</td>' +
        '</tr>'
    }).join('')
  }

  function renderSummary(snapshot) {
    var totals = snapshot && snapshot.totals ? snapshot.totals : {}
    var cost = totals.cost ? totals.cost : {}

    setText('total-tokens', num(totals.tokens))
    setText('total-calls', num(totals.calls))
    setText('input-tokens', num(totals.input))
    setText('output-tokens', num(totals.output))
    setText('cache-read', num(totals.cacheRead))
    setText('cache-hit-rate', pct(totals.cacheHitRate))

    if (typeof cost.amount === 'number' && isFinite(cost.amount)) {
      setText('cost-amount', money(cost))
      var note = '\u5DF2\u8BA1\u4EF7 ' + num(cost.pricedCalls) + ' \u6B21\u8C03\u7528'
      if (cost.complete === false) note = note + ' \xB7 \u542B\u672A\u5B9A\u4EF7\u8C03\u7528'
      if (cost.unpricedCalls) note = note + ' \xB7 \u672A\u5B9A\u4EF7 ' + num(cost.unpricedCalls) + ' \u6B21'
      setText('cost-note', note)
    } else {
      setText('cost-amount', '\u672A\u5B9A\u4EF7')
      var unpricedNote
      if (cost.unpricedCalls) {
        unpricedNote = '\u6709 ' + num(cost.unpricedCalls) + ' \u6B21\u8C03\u7528\u7F3A\u5C11\u4EF7\u683C\u89C4\u5219'
      } else if (cost.pricedCalls) {
        unpricedNote = '\u5B58\u5728\u591A\u79CD\u5E01\u79CD\uFF0C\u65E0\u6CD5\u6C47\u603B'
      } else {
        unpricedNote = '\u6CA1\u6709\u53EF\u5B9A\u4EF7\u7684\u8C03\u7528'
      }
      setText('cost-note', unpricedNote)
    }

    var range = snapshot && snapshot.range ? snapshot.range : {}
    if (range.from && range.to) {
      setText('range', range.from + ' ~ ' + range.to)
    } else {
      setText('range', '\u5168\u90E8\u65F6\u95F4')
    }

    renderProviders(snapshot && snapshot.byProvider ? snapshot.byProvider : [])
  }

  async function refresh() {
    if (busy) return
    busy = true
    var button = document.getElementById('refresh')
    if (button) button.disabled = true
    clearError()
    var errors = []

    try {
      var summary = await getJson(SUMMARY_URL)
      renderSummary(summary)
    } catch (error) {
      errors.push('\u7528\u91CF\u6570\u636E\u52A0\u8F7D\u5931\u8D25\uFF1A' + messageOf(error))
    }

    try {
      var daily = await getJson(DAILY_URL)
      renderDaily(daily)
    } catch (error) {
      errors.push('\u6309\u65E5\u6570\u636E\u52A0\u8F7D\u5931\u8D25\uFF1A' + messageOf(error))
    }

    if (errors.length > 0) {
      failures += 1
      showError(errors.join('\uFF1B'))
    } else {
      failures = 0
    }
    busy = false
    if (button) button.disabled = false
  }

  /** The page is on screen; auto-refresh pauses while it is hidden. */
  function visible() {
    return typeof document.visibilityState !== 'string' || document.visibilityState !== 'hidden'
  }

  /** Next refresh delay: the base interval, doubled per consecutive failure. */
  function pollDelay() {
    if (failures === 0) return BASE_MS
    var steps = Math.min(failures, 5)
    return Math.min(BASE_MS * Math.pow(2, steps), MAX_MS)
  }

  function schedule() {
    if (timer) window.clearTimeout(timer)
    timer = window.setTimeout(function () {
      timer = null
      // Lazy refresh: while the page is hidden no request is made; the timer
      // simply checks again later instead of hammering a failing API.
      if (!visible()) { schedule(); return }
      refresh().then(schedule, schedule)
    }, pollDelay())
  }

  function wake() {
    if (!visible()) return
    if (timer) { window.clearTimeout(timer); timer = null }
    refresh().then(schedule, schedule)
  }

  document.addEventListener('visibilitychange', wake)
  window.addEventListener('focus', wake)

  var button = document.getElementById('refresh')
  if (button) button.addEventListener('click', function () { refresh().then(schedule, schedule) })
  void refresh().then(schedule, schedule)
})()
</script>
</body>
</html>
`;

// src/host/api.ts
var API_PREFIX = "/token-usage-statistic/";
var ROUTES = {
  panel: `${API_PREFIX}panel`,
  summary: `${API_PREFIX}api/summary`,
  accounts: `${API_PREFIX}api/accounts`,
  daily: `${API_PREFIX}api/daily`,
  exportDaily: `${API_PREFIX}api/export/daily.csv`,
  exportSessions: `${API_PREFIX}api/export/sessions.csv`,
  exportJson: `${API_PREFIX}api/export.json`
};
function parseDays(value, fallback = 30) {
  if (value === null || value === "") return fallback;
  if (value === "all") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), 3650);
}
function parseLimit(value, fallback, max) {
  if (value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), max);
}
function isLoopbackRequest(request) {
  const address = request.socket?.remoteAddress;
  if (typeof address !== "string" || address === "") return true;
  return address === "::1" || address.startsWith("127.") || address.startsWith("::ffff:127.");
}
function writeResponse(response, status, headers, body) {
  try {
    if (response.writableEnded || response.destroyed) return;
    response.writeHead(status, headers);
    response.end(body);
  } catch {
  }
}
function sendJson(response, status, body, method = "GET") {
  const payload = JSON.stringify(body);
  writeResponse(response, status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": String(Buffer.byteLength(payload))
  }, method === "HEAD" ? void 0 : payload);
}
function sendDownload(response, contentType, filename, payload, method = "GET") {
  writeResponse(response, 200, {
    "content-type": contentType,
    "cache-control": "no-store",
    "content-disposition": `attachment; filename="${filename}"`,
    "content-length": String(Buffer.byteLength(payload))
  }, method === "HEAD" ? void 0 : payload);
}
function sendHtml(response, status, html, method = "GET") {
  writeResponse(response, status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-length": String(Buffer.byteLength(html))
  }, method === "HEAD" ? void 0 : html);
}
var IDLE_BACKFILL = {
  state: "idle",
  sessions: 0,
  events: 0,
  skipped: 0,
  inherited: 0,
  startedAt: null,
  finishedAt: null,
  error: null
};
function createHttpHandler(dependencies) {
  const now = dependencies.now ?? Date.now;
  return async function handle(request, response) {
    const method = typeof request.method === "string" ? request.method : "GET";
    let url;
    try {
      url = new URL(typeof request.url === "string" ? request.url : "/", "http://localhost");
    } catch {
      sendJson(response, 400, { error: "bad-request" }, method);
      return;
    }
    if (!isLoopbackRequest(request)) {
      sendJson(response, 403, { error: "loopback-only" }, method);
      return;
    }
    if (method !== "GET" && method !== "HEAD") {
      sendJson(response, 405, { error: "method-not-allowed" }, method);
      return;
    }
    try {
      switch (url.pathname) {
        case ROUTES.panel: {
          sendHtml(response, 200, PANEL_HTML, method);
          return;
        }
        case ROUTES.summary: {
          void dependencies.sessionNames.refresh(dependencies.store.sessionIds());
          const snapshot2 = dependencies.store.snapshot({
            days: parseDays(url.searchParams.get("days")),
            sessionLimit: parseLimit(url.searchParams.get("sessions"), 12, 100),
            recentLimit: parseLimit(url.searchParams.get("recent"), 20, 100),
            now: now(),
            backfill: dependencies.backfill(),
            budgets: dependencies.budgets(now()),
            refreshMs: dependencies.refreshMs,
            sessionNames: dependencies.sessionNames
          });
          sendJson(response, 200, snapshot2, method);
          return;
        }
        case ROUTES.accounts: {
          if (url.searchParams.get("refresh") === "1") dependencies.refreshAccounts();
          sendJson(response, 200, dependencies.accounts(), method);
          return;
        }
        case ROUTES.daily: {
          void dependencies.sessionNames.refresh(dependencies.store.sessionIds());
          const snapshot2 = dependencies.store.dailyDetails({
            days: parseDays(url.searchParams.get("days")),
            sessionLimit: parseLimit(url.searchParams.get("sessions"), 12, 100),
            now: now(),
            sessionNames: dependencies.sessionNames
          });
          sendJson(response, 200, snapshot2, method);
          return;
        }
        case ROUTES.exportDaily: {
          sendDownload(response, "text/csv; charset=utf-8", "token-usage-daily.csv", dailyCsv(dependencies.store), method);
          return;
        }
        case ROUTES.exportSessions: {
          sendDownload(response, "text/csv; charset=utf-8", "token-usage-sessions.csv", sessionsCsv(dependencies.store), method);
          return;
        }
        case ROUTES.exportJson: {
          const body = jsonExport({
            store: dependencies.store,
            accounts: dependencies.accounts().accounts,
            budgets: dependencies.budgets(now()),
            exportedAt: now()
          });
          sendJson(response, 200, body, method);
          return;
        }
        default:
          sendJson(response, 404, { error: "not-found", path: url.pathname }, method);
      }
    } catch (error) {
      sendJson(response, 500, { error: "internal", message: error instanceof Error ? error.message : String(error) }, method);
    }
  };
}

// src/host/accounts/registry.ts
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// src/host/accounts/net.ts
var MAX_BYTES = 1024 * 1024;
var AccountError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.name = "AccountError";
    this.code = code;
  }
};
function isLoopbackHost(hostname) {
  return hostname === "127.0.0.1" || hostname === "::1" || hostname === "localhost";
}
function statusCodeFor(status) {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate-limited";
  if (status === 404 || status === 405) return "unsupported";
  if (status >= 500) return "unavailable";
  return "invalid-response";
}
async function fetchJson(url, options = {}, fetchImpl = fetch) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new AccountError("invalid-url", "account endpoint is not a valid URL");
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new AccountError("invalid-url", "account endpoint must not embed credentials");
  }
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopbackHost(parsed.hostname))) {
    throw new AccountError("insecure-url", "account endpoint must use HTTPS");
  }
  let response;
  try {
    response = await fetchImpl(parsed.href, {
      method: "GET",
      headers: { accept: "application/json", ...options.headers ?? {} },
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? 15e3)
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new AccountError("timeout", "account endpoint timed out");
    throw new AccountError("network", "account endpoint is unreachable");
  }
  if (response.status >= 300 && response.status < 400) {
    throw new AccountError("redirect", "account endpoint redirected; refusing to follow");
  }
  if (!response.ok) {
    throw new AccountError(statusCodeFor(response.status), `account endpoint returned HTTP ${response.status}`);
  }
  const text = await response.text();
  if (text.length > (options.maxBytes ?? MAX_BYTES)) {
    throw new AccountError("too-large", "account response exceeded the size limit");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AccountError("invalid-json", "account endpoint returned invalid JSON");
  }
}

// src/host/accounts/schemes.ts
function pointerValue(root, pointer) {
  if (pointer === void 0 || pointer === "") return root;
  if (!pointer.startsWith("/")) return void 0;
  let current = root;
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (Array.isArray(current)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0) return void 0;
      current = current[index];
    } else if (current !== null && typeof current === "object") {
      current = current[key];
    } else {
      return void 0;
    }
  }
  return current;
}
function numberOrNull(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}
function stringOrNull(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
function emptyBalance(currency = null) {
  return { currency, total: null, used: null, limit: null, granted: null, toppedUp: null, available: null };
}
function schemeForProvider(providerId, baseURL) {
  const id = providerId.toLowerCase();
  let host = "";
  if (typeof baseURL === "string") {
    try {
      host = new URL(baseURL).hostname.toLowerCase();
    } catch {
      host = "";
    }
  }
  if (id.includes("deepseek") || host === "api.deepseek.com") return "deepseek";
  if (id.includes("moonshot") || host.includes("moonshot")) return "moonshot";
  if (id.includes("zai") || id.includes("zhipu") || host.includes("z.ai") || host.includes("bigmodel.cn")) return "zai";
  if (id.includes("openrouter") || host.includes("openrouter.ai")) return "openrouter";
  if (id.includes("orcarouter") || host.includes("orcarouter")) return "orcarouter";
  return null;
}
function originOf(baseURL) {
  try {
    return new URL(baseURL);
  } catch {
    throw new AccountError("invalid-url", "provider base URL is invalid");
  }
}
function schemeURL(scheme, baseURL) {
  const base = originOf(baseURL);
  switch (scheme) {
    case "deepseek":
      return new URL("/user/balance", base.origin).href;
    case "moonshot":
      return new URL("/v1/users/me/balance", base.origin).href;
    case "zai":
      return new URL("/api/paas/v4/balance", base.origin).href;
    case "openrouter":
      return new URL("/api/v1/credits", base.origin).href;
    case "orcarouter": {
      const pathname = base.pathname.replace(/\/+$/, "");
      const prefix = pathname === "" ? "/v1" : pathname.endsWith("/v1") ? pathname : `${pathname}/v1`;
      return new URL(`${prefix}/balance`, base.origin).href;
    }
  }
}
function walletTotal(entries, currency) {
  if (!Array.isArray(entries)) return 0;
  let total = 0;
  for (const entry of entries) {
    if (entry === null || typeof entry !== "object") continue;
    const record = entry;
    const entryCurrency = stringOrNull(record.unit) ?? stringOrNull(record.currency) ?? currency;
    if (entryCurrency.toUpperCase() !== currency) continue;
    total += numberOrNull(record.balance_usd ?? record.balance ?? record.amount) ?? 0;
  }
  return total;
}
function parseSchemeBalance(scheme, json) {
  const body = json !== null && typeof json === "object" ? json : {};
  if (scheme === "deepseek") {
    const infos = Array.isArray(body.balance_infos) ? body.balance_infos : [];
    const info = infos.find((entry) => entry?.currency === "CNY") ?? infos[0];
    const total = numberOrNull(info?.total_balance);
    if (total === null) throw new AccountError("invalid-response", "DeepSeek balance response is missing total_balance");
    return {
      currency: stringOrNull(info?.currency),
      total,
      used: null,
      limit: null,
      granted: numberOrNull(info?.granted_balance),
      toppedUp: numberOrNull(info?.topped_up_balance),
      available: typeof body.is_available === "boolean" ? body.is_available : total > 0
    };
  }
  if (scheme === "moonshot") {
    const data = body.data ?? {};
    const available = numberOrNull(data.available_balance);
    if (available === null) throw new AccountError("invalid-response", "Moonshot balance response is missing available_balance");
    return {
      currency: stringOrNull(data.currency),
      total: available,
      used: null,
      limit: null,
      granted: numberOrNull(data.voucher_balance),
      toppedUp: numberOrNull(data.cash_balance),
      available: available > 0
    };
  }
  if (scheme === "zai") {
    const data = body.data ?? {};
    const total = numberOrNull(data.total_balance) ?? numberOrNull(data.available_balance);
    if (total === null) throw new AccountError("invalid-response", "Z.ai balance response is missing total_balance");
    return {
      currency: stringOrNull(data.currency),
      total,
      used: null,
      limit: null,
      granted: null,
      toppedUp: numberOrNull(data.available_balance),
      available: total > 0
    };
  }
  if (scheme === "openrouter") {
    const totalCredits = numberOrNull(body.data?.total_credits);
    const totalUsage = numberOrNull(body.data?.total_usage);
    if (totalCredits === null || totalUsage === null) {
      throw new AccountError("invalid-response", "OpenRouter credits response is missing totals");
    }
    const remaining2 = totalCredits - totalUsage;
    return {
      currency: "USD",
      total: remaining2,
      used: totalUsage,
      limit: totalCredits,
      granted: null,
      toppedUp: null,
      available: remaining2 > 0
    };
  }
  const currency = stringOrNull(body.unit)?.toUpperCase() ?? null;
  const paid = numberOrNull(body.paid_balance);
  if (currency === null || paid === null) throw new AccountError("invalid-response", "OrcaRouter wallet response is missing unit or paid_balance");
  const remaining = paid + walletTotal(body.free_credit, currency) + walletTotal(body.promo_credits, currency);
  return {
    currency,
    total: remaining,
    used: null,
    limit: null,
    granted: null,
    toppedUp: null,
    available: remaining > 0
  };
}
function parseGenericBalance(json, mapping) {
  const balance = emptyBalance(stringOrNull(pointerValue(json, mapping.currency)));
  balance.total = numberOrNull(pointerValue(json, mapping.total));
  balance.used = numberOrNull(pointerValue(json, mapping.used));
  balance.limit = numberOrNull(pointerValue(json, mapping.limit));
  balance.granted = numberOrNull(pointerValue(json, mapping.granted));
  balance.toppedUp = numberOrNull(pointerValue(json, mapping.toppedUp));
  const available = pointerValue(json, mapping.available);
  balance.available = typeof available === "boolean" ? available : balance.total !== null ? balance.total > 0 : null;
  if (balance.total === null && balance.used === null && balance.limit === null) {
    throw new AccountError("invalid-response", "generic balance mapping produced no numeric value");
  }
  return balance;
}
function windowOf(json, index, mapping) {
  const id = stringOrNull(pointerValue(json, mapping.fields.id)) ?? `window-${index + 1}`;
  const label = stringOrNull(pointerValue(json, mapping.fields.label)) ?? id;
  return {
    id,
    label,
    used: numberOrNull(pointerValue(json, mapping.fields.used)),
    limit: numberOrNull(pointerValue(json, mapping.fields.limit)),
    remaining: numberOrNull(pointerValue(json, mapping.fields.remaining)),
    unit: stringOrNull(pointerValue(json, mapping.fields.unit)),
    resetAt: stringOrNull(pointerValue(json, mapping.fields.resetAt))
  };
}
function parseGenericSubscription(json, mapping) {
  const windows = pointerValue(json, mapping.windows);
  if (!Array.isArray(windows)) throw new AccountError("invalid-response", "generic subscription mapping did not select a window array");
  return {
    plan: stringOrNull(pointerValue(json, mapping.plan)),
    windows: windows.map((entry, index) => windowOf(entry, index, mapping))
  };
}

// src/host/accounts/registry.ts
var DEFAULT_ACCOUNT_SOURCES = {
  desktopAccount: true,
  officialApi: true,
  providers: true,
  monitors: true
};
var MIN_REFRESH_MS = 6e4;
var MAX_BACKOFF_MS = 30 * 6e4;
function nextCycleDelay(baseMs, failures) {
  if (!Number.isFinite(baseMs) || baseMs <= 0) return 6e5;
  const count2 = Number.isFinite(failures) ? Math.max(0, Math.floor(failures)) : 0;
  if (count2 === 0) return baseMs;
  return Math.min(baseMs * 2 ** Math.min(count2, 5), Math.max(baseMs, MAX_BACKOFF_MS));
}
function clampRefresh(value, fallback) {
  return Number.isFinite(value) && value >= MIN_REFRESH_MS ? Math.floor(value) : fallback;
}
function emptyAccount(definition) {
  return {
    id: definition.id,
    displayName: definition.displayName,
    mode: definition.mode,
    adapter: definition.adapter,
    configured: false,
    status: "unconfigured",
    stale: false,
    fetchedAt: null,
    lastAttemptAt: null,
    lastError: null,
    source: { kind: definition.adapter === "host" ? "host-service" : definition.adapter === "http" ? "http" : "unsupported", ...definition.baseURL === void 0 ? {} : { origin: definition.baseURL } }
  };
}
function walletNumber(value) {
  return numberOrNull(value);
}
function balanceOfWallets(wallets, bonus) {
  const sums = /* @__PURE__ */ new Map();
  const add = (entries, key) => {
    for (const entry2 of entries) {
      if (entry2 === null || typeof entry2 !== "object") continue;
      const record = entry2;
      const currency2 = stringOrNull(record.currency) ?? "CNY";
      const amount = walletNumber(record.balance) ?? 0;
      const current = sums.get(currency2) ?? { total: 0, granted: 0 };
      current[key] += amount;
      sums.set(currency2, current);
    }
  };
  add(wallets, "total");
  add(bonus, "granted");
  const entry = [...sums.entries()].find(([currency2]) => currency2 === "CNY") ?? [...sums.entries()][0];
  if (entry === void 0) return { currency: null, total: null, used: null, limit: null, granted: null, toppedUp: null, available: null };
  const [currency, value] = entry;
  const total = value.total + value.granted;
  return {
    currency,
    total,
    used: null,
    limit: null,
    granted: value.granted,
    toppedUp: value.total,
    available: total > 0
  };
}
var AccountRegistry = class {
  options;
  now;
  views = /* @__PURE__ */ new Map();
  definitions = [];
  refreshing = false;
  disposed = false;
  timer;
  /** Consecutive refresh cycles that ended with at least one account error. */
  failures = 0;
  /** Ids whose source switch is off; never queried and excluded from the snapshot. */
  disabledIds = /* @__PURE__ */ new Set();
  constructor(options) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.options.config = {
      ...options.config,
      enabled: options.config.enabled !== false,
      refreshMs: clampRefresh(options.config.refreshMs, 6e5),
      sources: { ...DEFAULT_ACCOUNT_SOURCES, ...options.config.sources },
      providers: options.config.providers ?? {}
    };
    this.seedDisabledIds();
  }
  /** Static disabled ids: class switches, per-monitor switches, provider dict. */
  seedDisabledIds() {
    this.disabledIds = /* @__PURE__ */ new Set();
    const sources = this.options.config.sources;
    if (!sources.desktopAccount) this.disabledIds.add("deepseek-account");
    if (!sources.officialApi) this.disabledIds.add("deepseek-api");
    for (const monitor of this.options.config.monitors) {
      if (monitor.enabled === false || !sources.monitors) this.disabledIds.add(monitor.id);
    }
    for (const [id, enabled] of Object.entries(this.options.config.providers)) {
      if (!enabled) this.disabledIds.add(id);
    }
  }
  /**
   * Apply a configuration change (e.g. from the settings UI) without a plugin
   * restart. Re-seeds the disabled ids so newly toggled source switches apply
   * immediately, then refreshes right away when accounts are enabled. The
   * periodic cycle also re-reads the switches on every run.
   */
  reconfigure(config) {
    this.options.config = {
      ...config,
      enabled: config.enabled !== false,
      refreshMs: clampRefresh(config.refreshMs, 6e5),
      sources: { ...DEFAULT_ACCOUNT_SOURCES, ...config.sources },
      providers: config.providers ?? {}
    };
    this.seedDisabledIds();
    if (!this.disposed && !this.refreshing && this.options.config.enabled) {
      void this.refresh();
    }
  }
  /** Load the previous snapshot so the panel has data before the first query. */
  async loadCache() {
    try {
      const text = await readFile(path.join(this.options.dataDir, "accounts.json"), "utf8");
      const parsed = JSON.parse(text);
      if (parsed.version !== 1 || !Array.isArray(parsed.accounts)) return;
      for (const account of parsed.accounts) {
        if (account !== null && typeof account === "object" && typeof account.id === "string") {
          this.views.set(account.id, { ...account, stale: account.fetchedAt !== null });
        }
      }
    } catch {
    }
  }
  /** Whether a refresh cycle is running. */
  isRefreshing() {
    return this.refreshing;
  }
  /** The wire snapshot. */
  snapshot() {
    const order = this.definitions.length > 0 ? this.definitions.map((entry) => entry.id) : [...this.views.keys()];
    const accounts = order.map((id) => this.views.get(id)).filter((entry) => entry !== void 0 && !this.disabledIds.has(entry.id));
    for (const view of this.views.values()) {
      if (!order.includes(view.id) && !this.disabledIds.has(view.id)) accounts.push(view);
    }
    return {
      schemaVersion: 1,
      generatedAt: this.now(),
      refreshMs: this.options.config.refreshMs,
      refreshing: this.refreshing,
      accounts
    };
  }
  /**
   * Refresh every account once; concurrent calls share the running cycle.
   *
   * This method never rejects: discovery failures are logged and treated as a
   * failed cycle, so a broken provider or settings service cannot surface as an
   * unhandled rejection in the host.
   */
  async refresh() {
    if (this.refreshing || this.disposed) return;
    this.refreshing = true;
    let failed = false;
    try {
      const definitions = await this.discover();
      this.definitions = definitions;
      for (const definition of definitions) {
        if (!this.views.has(definition.id)) this.views.set(definition.id, emptyAccount(definition));
      }
      await Promise.all(definitions.map((definition) => this.queryOne(definition)));
      failed = definitions.some((definition) => this.views.get(definition.id)?.status === "error");
      await this.persist();
    } catch (error) {
      failed = true;
      const message = error instanceof Error ? error.message : String(error);
      this.options.log?.(`account refresh failed: ${message}`);
    } finally {
      this.refreshing = false;
    }
    this.failures = failed ? this.failures + 1 : 0;
  }
  /**
   * Start the periodic refresh; returns its disposer.
   *
   * When accounts are disabled this is a no-op: no provider endpoint is ever
   * queried in the background. After a cycle that ended with errors the next
   * cycle is delayed exponentially (capped), so a failing endpoint is not
   * hammered until it recovers.
   */
  start() {
    if (!this.options.config.enabled) return () => {
    };
    this.schedule(1500);
    return () => {
      this.disposed = true;
      if (this.timer !== void 0) {
        clearTimeout(this.timer);
        this.timer = void 0;
      }
    };
  }
  schedule(delay) {
    if (this.disposed) return;
    this.timer = setTimeout(() => {
      this.timer = void 0;
      void this.runCycle();
    }, delay);
  }
  async runCycle() {
    if (this.disposed) return;
    await this.refresh();
    if (this.disposed) return;
    this.schedule(nextCycleDelay(this.options.config.refreshMs, this.failures));
  }
  async discover() {
    const definitions = [];
    this.seedDisabledIds();
    const explicit = new Map(this.options.config.monitors.map((monitor) => [monitor.id, monitor]));
    const sources = this.options.config.sources;
    const providerEnabled = (id) => {
      const value = this.options.config.providers[id];
      return value === void 0 ? true : value;
    };
    if (this.options.services.get("deepseekAccount") !== void 0) {
      if (sources.desktopAccount) {
        definitions.push({
          id: "deepseek-account",
          displayName: "DeepSeek Account",
          mode: "balance",
          adapter: "host"
        });
      } else {
        this.disabledIds.add("deepseek-account");
      }
    }
    const settings = this.options.services.get("settings");
    if (settings !== void 0 && typeof settings.describe === "function") {
      let descriptors = [];
      try {
        descriptors = settings.describe({ redactSecrets: true });
      } catch {
        descriptors = [];
      }
      const piAI = descriptors.find((entry) => String(entry.ns).endsWith("llm-pi-ai"));
      const providers = piAI?.value !== null && typeof piAI?.value === "object" ? piAI.value.providers : void 0;
      if (providers !== null && typeof providers === "object" && !Array.isArray(providers)) {
        for (const [id, raw] of Object.entries(providers)) {
          if (raw === null || typeof raw !== "object") continue;
          if (!sources.providers || !providerEnabled(id)) {
            this.disabledIds.add(id);
            continue;
          }
          const profile = raw;
          const baseURL = stringOrNull(profile.baseURL) ?? void 0;
          const credentialRef = stringOrNull(profile.apiKeyEnv) ?? void 0;
          const displayName = stringOrNull(profile.displayName) ?? id;
          const scheme = schemeForProvider(id, baseURL);
          definitions.push(
            scheme === null ? {
              id,
              displayName,
              mode: "balance",
              adapter: "unsupported",
              baseURL,
              credentialRef,
              reason: "no public balance interface"
            } : { id, displayName, mode: "balance", adapter: "http", baseURL, credentialRef, scheme }
          );
        }
      }
      const deepseek = descriptors.find((entry) => String(entry.ns).endsWith("llm-deepseek"));
      if (deepseek !== void 0) {
        if (sources.officialApi) {
          const value = deepseek.value !== null && typeof deepseek.value === "object" ? deepseek.value : {};
          definitions.push({
            id: "deepseek-api",
            displayName: "DeepSeek API",
            mode: "balance",
            adapter: "http",
            baseURL: stringOrNull(value.baseURL) ?? "https://api.deepseek.com",
            credentialRef: stringOrNull(value.apiKeyEnv) ?? "DEEPSEEK_API_KEY",
            scheme: "deepseek"
          });
        } else {
          this.disabledIds.add("deepseek-api");
        }
      }
    }
    for (const monitor of explicit.values()) {
      if (monitor.enabled === false || !sources.monitors) {
        this.disabledIds.add(monitor.id);
        continue;
      }
      const index = definitions.findIndex((entry) => entry.id === monitor.id);
      const definition = {
        id: monitor.id,
        displayName: monitor.displayName ?? monitor.id,
        mode: monitor.mode,
        adapter: "http",
        baseURL: monitor.baseURL,
        credentialRef: monitor.credentialRef,
        scheme: monitor.scheme ?? schemeForProvider(monitor.id, monitor.baseURL) ?? void 0,
        headers: monitor.headers,
        balance: monitor.balance,
        subscription: monitor.subscription,
        timeoutMs: monitor.timeoutMs
      };
      if (index >= 0) definitions[index] = definition;
      else definitions.push(definition);
    }
    const seen = /* @__PURE__ */ new Set();
    return definitions.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
  }
  async queryOne(definition) {
    const previous = this.views.get(definition.id);
    const now = this.now();
    const base = previous ?? emptyAccount(definition);
    const started = { ...base, adapter: definition.adapter, mode: definition.mode, lastAttemptAt: now };
    try {
      const outcome = await this.query(definition);
      if (outcome === "unconfigured") {
        this.views.set(definition.id, {
          ...started,
          configured: false,
          status: "unconfigured",
          stale: false,
          lastError: null
        });
        return;
      }
      if (outcome === "unsupported") {
        this.views.set(definition.id, {
          ...started,
          configured: false,
          status: "unsupported",
          stale: false,
          lastError: definition.reason ?? null
        });
        return;
      }
      this.views.set(definition.id, {
        ...started,
        configured: true,
        status: "ok",
        stale: false,
        fetchedAt: now,
        lastError: null,
        ...outcome
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.options.log?.(`account ${definition.id} refresh failed: ${message}`);
      this.views.set(definition.id, {
        ...started,
        status: "error",
        stale: previous?.fetchedAt !== null && previous?.fetchedAt !== void 0,
        lastError: message
      });
    }
  }
  async query(definition) {
    if (definition.adapter === "unsupported") return "unsupported";
    if (definition.adapter === "host") return this.queryHost();
    return this.queryHTTP(definition);
  }
  async queryHost() {
    const service = this.options.services.get("deepseekAccount");
    if (service === void 0) return "unsupported";
    const state = await service.getState();
    if (state?.status !== "credential-stored") return "unconfigured";
    const balance = await service.getBalance({
      version: this.options.version,
      locale: "en",
      timezoneOffsetSeconds: -(/* @__PURE__ */ new Date()).getTimezoneOffset() * 60
    });
    if (balance === null) return "unconfigured";
    if (balance.status !== "ready") throw new AccountError("account-failed", "the DeepSeek account balance query failed");
    return { balance: balanceOfWallets(balance.value ?? [], balance.bonusWallets ?? []) };
  }
  async queryHTTP(definition) {
    if (definition.baseURL === void 0 || definition.baseURL === "") {
      throw new AccountError("invalid-config", "account monitor has no baseURL");
    }
    const credentials = this.options.services.get("credentials");
    let apiKey;
    if (definition.credentialRef !== void 0 && definition.credentialRef !== "") {
      if (credentials === void 0) return "unconfigured";
      const info = await credentials.describe(definition.credentialRef);
      if (!info.configured) return "unconfigured";
      const resolved = await credentials.resolve(definition.credentialRef);
      if (resolved === void 0 || resolved.value === "") return "unconfigured";
      apiKey = resolved.value;
    }
    const headers = { ...definition.headers ?? {} };
    if (apiKey !== void 0) headers.authorization = `Bearer ${apiKey}`;
    if (definition.mode === "subscription") {
      if (definition.subscription === void 0) return "unsupported";
      const json2 = await fetchJson(definition.baseURL, { headers, timeoutMs: definition.timeoutMs ?? this.options.config.timeoutMs }, this.options.fetchImpl);
      return { subscription: parseGenericSubscription(json2, definition.subscription) };
    }
    const url = definition.scheme === void 0 ? definition.baseURL : schemeURL(definition.scheme, definition.baseURL);
    const json = await fetchJson(url, { headers, timeoutMs: definition.timeoutMs ?? this.options.config.timeoutMs }, this.options.fetchImpl);
    const balance = definition.scheme === void 0 ? definition.balance === void 0 ? void 0 : parseGenericBalance(json, definition.balance) : parseSchemeBalance(definition.scheme, json);
    if (balance === void 0) return "unsupported";
    return { balance };
  }
  async persist() {
    const file = path.join(this.options.dataDir, "accounts.json");
    const payload = { version: 1, updatedAt: this.now(), accounts: this.snapshot().accounts };
    try {
      await mkdir(this.options.dataDir, { recursive: true });
      await writeFile(file, `${JSON.stringify(payload)}
`, "utf8");
    } catch (error) {
      this.options.log?.(`account cache could not be written: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
};
function emptyAccountsPayload(refreshMs = 6e5) {
  return { schemaVersion: 1, generatedAt: Date.now(), refreshMs, refreshing: false, accounts: [] };
}
function readMonitors(value) {
  if (!Array.isArray(value)) return [];
  const monitors = [];
  for (const raw of value) {
    if (raw === null || typeof raw !== "object") continue;
    const record = raw;
    const id = stringOrNull(record.id);
    const baseURL = stringOrNull(record.baseURL);
    const mode = record.mode === "subscription" ? "subscription" : "balance";
    if (id === null || baseURL === null) continue;
    monitors.push({
      id,
      mode,
      baseURL,
      ...stringOrNull(record.displayName) === null ? {} : { displayName: stringOrNull(record.displayName) },
      ...stringOrNull(record.credentialRef) === null ? {} : { credentialRef: stringOrNull(record.credentialRef) },
      ...record.scheme === "deepseek" || record.scheme === "moonshot" || record.scheme === "zai" || record.scheme === "openrouter" || record.scheme === "orcarouter" ? { scheme: record.scheme } : {},
      ...record.enabled === void 0 ? {} : { enabled: record.enabled !== false },
      ...record.headers !== null && typeof record.headers === "object" ? { headers: record.headers } : {},
      ...record.balance !== null && typeof record.balance === "object" ? { balance: record.balance } : {},
      ...record.subscription !== null && typeof record.subscription === "object" ? { subscription: record.subscription } : {},
      ...numberOrNull(record.timeoutMs) === null ? {} : { timeoutMs: numberOrNull(record.timeoutMs) }
    });
  }
  return monitors;
}

// src/host/cost.ts
function createCostAccumulator() {
  return { pricedCalls: 0, unpricedCalls: 0, amounts: /* @__PURE__ */ new Map(), ruleIds: /* @__PURE__ */ new Set() };
}
function applyCostSample(accumulator, sample, direction = 1) {
  if (sample.counted !== true) return;
  if (sample.complete !== true) {
    accumulator.unpricedCalls = Math.max(0, accumulator.unpricedCalls + direction);
    return;
  }
  accumulator.pricedCalls = Math.max(0, accumulator.pricedCalls + direction);
  accumulator.ruleIds.add(sample.ruleId);
  const previous = accumulator.amounts.get(sample.currency) ?? 0;
  const next = previous + direction * sample.amount;
  if (next === 0) accumulator.amounts.delete(sample.currency);
  else accumulator.amounts.set(sample.currency, next);
}
function mergeCost(into, from2) {
  into.pricedCalls += from2.pricedCalls;
  into.unpricedCalls += from2.unpricedCalls;
  for (const [currency, amount] of from2.amounts) {
    const next = (into.amounts.get(currency) ?? 0) + amount;
    if (next === 0) into.amounts.delete(currency);
    else into.amounts.set(currency, next);
  }
  if (from2.pricedCalls > 0) for (const ruleId of from2.ruleIds) into.ruleIds.add(ruleId);
  return into;
}
function roundAmount(amount) {
  return Math.round(amount * 1e6) / 1e6;
}
function renderCost(accumulator) {
  const complete = accumulator.unpricedCalls === 0 && accumulator.amounts.size <= 1;
  const entry = complete ? [...accumulator.amounts.entries()][0] : void 0;
  return {
    amount: complete ? entry === void 0 ? 0 : roundAmount(entry[1]) : null,
    currency: entry?.[0] ?? null,
    complete,
    pricedCalls: accumulator.pricedCalls,
    unpricedCalls: accumulator.unpricedCalls,
    ruleIds: [...accumulator.ruleIds].sort()
  };
}
function renderSampleCost(sample) {
  if (sample.counted !== true) {
    return { amount: 0, currency: null, complete: true, pricedCalls: 0, unpricedCalls: 0, ruleIds: [] };
  }
  if (sample.complete !== true) {
    return { amount: null, currency: null, complete: false, pricedCalls: 0, unpricedCalls: 1, ruleIds: [] };
  }
  return {
    amount: roundAmount(sample.amount),
    currency: sample.currency,
    complete: true,
    pricedCalls: 1,
    unpricedCalls: 0,
    ruleIds: [sample.ruleId]
  };
}

// src/host/usage.ts
function count(value) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.round(number);
}
function dayKey(time) {
  const date2 = new Date(Number.isFinite(time) ? time : Date.now());
  const month = String(date2.getMonth() + 1).padStart(2, "0");
  const day = String(date2.getDate()).padStart(2, "0");
  return `${date2.getFullYear()}-${month}-${day}`;
}
function emptyBuckets() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
}
function bucketsOf(usage) {
  const source = usage !== null && typeof usage === "object" ? usage : {};
  return {
    input: count(source.inputTokens),
    output: count(source.outputTokens),
    cacheRead: count(source.cacheReadTokens),
    cacheWrite: count(source.cacheWriteTokens)
  };
}
function totalTokens(buckets) {
  return buckets.input + buckets.output + buckets.cacheRead + buckets.cacheWrite;
}
function cacheHitRate(buckets) {
  const prompt = buckets.input + buckets.cacheRead + buckets.cacheWrite;
  if (prompt <= 0) return null;
  return Math.round(buckets.cacheRead / prompt * 1e3) / 10;
}
function hasTokens(buckets) {
  return totalTokens(buckets) > 0;
}
function sampleDraftOf(event) {
  if (event === null || typeof event !== "object") return null;
  const data = event.data;
  if (data === void 0 || data === null || typeof data !== "object") return null;
  if (event.type === "assistant/chunk") {
    const chunk = data.chunk;
    if (chunk === null || typeof chunk !== "object" || chunk.type !== "usage") return null;
    if (chunk.usage === null || typeof chunk.usage !== "object") return null;
    return { key: `${Number(data.turn)}:${Number(data.step)}`, kind: "assistant", usage: chunk.usage };
  }
  if (event.type === "assistant/message") {
    if (data.usage === null || data.usage === void 0 || typeof data.usage !== "object") return null;
    return { key: `${Number(data.turn)}:${Number(data.step)}`, kind: "assistant", usage: data.usage };
  }
  if (event.type === "compaction/summary") {
    if (data.usage === null || data.usage === void 0 || typeof data.usage !== "object") return null;
    const id = typeof data.compactionId === "string" && data.compactionId.length > 0 ? data.compactionId : String(event.seq);
    return { key: `compaction:${id}`, kind: "compaction", usage: data.usage };
  }
  return null;
}
function firstString(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return "";
}
function routeOf(event) {
  if (event === null || typeof event !== "object") return null;
  const data = event.data;
  if (data === void 0 || data === null || typeof data !== "object") return null;
  const source = data.message?.source;
  const sourceProvider = firstString(source?.provider);
  const sourceModel = firstString(source?.model);
  if (sourceModel !== "") return { provider: sourceProvider || "unknown", model: sourceModel };
  const directProvider = firstString(data.provider);
  const directModel = firstString(data.model);
  if (directModel !== "") return { provider: directProvider || "unknown", model: directModel };
  const config = data.header?.config;
  const headerProvider = firstString(config?.provider);
  const headerModel = firstString(config?.model);
  if (headerModel !== "") return { provider: headerProvider || "unknown", model: headerModel };
  return null;
}
function makeSample(input) {
  const buckets = bucketsOf(input.usage);
  if (!hasTokens(buckets)) return null;
  const seq = Number.isFinite(input.seq) ? Math.floor(input.seq) : -1;
  if (seq < 0) return null;
  const time = Number.isFinite(input.time) ? input.time : Date.now();
  return {
    version: 2,
    sessionId: input.sessionId,
    seq,
    time,
    day: dayKey(time),
    sampleKey: input.key,
    kind: input.kind,
    provider: input.provider || "unknown",
    model: input.model || "unknown",
    buckets
  };
}
function isV2(value) {
  return value.version === 2 && typeof value.sampleKey === "string" && typeof value.kind === "string";
}
function sanitizeSample(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw;
  const sessionId = typeof value.sessionId === "string" && value.sessionId.length > 0 ? value.sessionId : "";
  if (sessionId === "") return null;
  const seq = Number.isFinite(value.seq) ? Math.floor(value.seq) : -1;
  if (seq < 0) return null;
  const time = Number.isFinite(value.time) ? value.time : Date.now();
  if (isV2(value)) {
    const buckets2 = value.buckets;
    if (buckets2 === null || typeof buckets2 !== "object") return null;
    const normalized = {
      input: count(buckets2.input),
      output: count(buckets2.output),
      cacheRead: count(buckets2.cacheRead),
      cacheWrite: count(buckets2.cacheWrite)
    };
    if (!hasTokens(normalized)) return null;
    return {
      version: 2,
      sessionId,
      seq,
      time,
      day: typeof value.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.day) ? value.day : dayKey(time),
      sampleKey: value.sampleKey,
      kind: value.kind === "compaction" ? "compaction" : "assistant",
      provider: typeof value.provider === "string" && value.provider.length > 0 ? value.provider : "unknown",
      model: typeof value.model === "string" && value.model.length > 0 ? value.model : "unknown",
      buckets: normalized
    };
  }
  const usage = value.usage;
  if (usage === null || typeof usage !== "object") return null;
  const buckets = bucketsOf(usage);
  if (!hasTokens(buckets)) return null;
  return {
    version: 2,
    sessionId,
    seq,
    time,
    day: typeof value.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.day) ? value.day : dayKey(time),
    sampleKey: `assistant:${seq}`,
    kind: "assistant",
    provider: typeof value.provider === "string" && value.provider.length > 0 ? value.provider : "unknown",
    model: typeof value.model === "string" && value.model.length > 0 ? value.model : "unknown",
    buckets
  };
}

// src/host/budgets.ts
var WARN_AT = 80;
function resolveBudgetConfig(value) {
  const config = value !== null && typeof value === "object" ? value : {};
  const currency = typeof config.currency === "string" && /^[A-Z]{3}$/.test(config.currency) ? config.currency : "USD";
  const limit = (raw) => {
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };
  return { currency, daily: limit(config.daily), monthly: limit(config.monthly) };
}
function windowOf2(limit, currency, accumulator) {
  const rendered = renderCost(accumulator);
  const sameCurrency = rendered.currency === null || rendered.currency === currency;
  const costComplete = rendered.complete && sameCurrency;
  const spend = rendered.amount;
  const percent2 = limit !== null && spend !== null ? Math.round(spend / limit * 1e3) / 10 : null;
  if (!costComplete) {
    return { limit, currency, spend: null, percent: null, costComplete, level: null };
  }
  const level = limit !== null && percent2 !== null ? percent2 >= 100 ? "exceeded" : percent2 >= WARN_AT ? "warn" : "ok" : null;
  return {
    limit,
    currency,
    spend,
    percent: percent2,
    costComplete,
    level
  };
}
function budgetState(store, config, now = Date.now()) {
  const day = dayKey(now);
  const month = day.slice(0, 7);
  const daily = store.costBetween(day, day);
  const monthly = store.costBetween(`${month}-01`, day);
  return {
    currency: config.currency,
    daily: windowOf2(config.daily, config.currency, daily),
    monthly: windowOf2(config.monthly, config.currency, monthly)
  };
}

// src/host/backfill.ts
var Backfill = class {
  options;
  running = false;
  status = {
    state: "idle",
    sessions: 0,
    events: 0,
    skipped: 0,
    inherited: 0,
    startedAt: null,
    finishedAt: null,
    error: null
  };
  constructor(options) {
    this.options = options;
  }
  /** Current progress (a detached copy). */
  getStatus() {
    return { ...this.status };
  }
  publish(patch) {
    this.status = { ...this.status, ...patch };
    this.options.onChange?.(this.getStatus());
  }
  /** Run one scan; concurrent calls are no-ops. */
  async run() {
    if (this.running) return;
    this.running = true;
    const now = this.options.now ?? Date.now;
    this.publish({ state: "running", startedAt: now(), finishedAt: null, error: null, sessions: 0, events: 0, skipped: 0, inherited: 0 });
    try {
      const sessions = await this.options.persistence.list();
      let cursor = 0;
      let events = 0;
      while (cursor < sessions.length) {
        const batch = sessions.slice(cursor, cursor + 8);
        cursor += batch.length;
        await Promise.all(batch.map((session) => this.scanOne(session)));
        events = this.status.events;
        this.publish({ events });
      }
      this.publish({ state: "done", events, finishedAt: now() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.options.log?.(`historical scan failed: ${message}`);
      this.publish({ state: "error", error: message, finishedAt: now() });
    } finally {
      this.running = false;
    }
  }
  async scanOne(session) {
    const sessionId = typeof session?.header?.id === "string" ? session.header.id : "";
    if (sessionId === "") return;
    const last = this.options.lastSeqOf(sessionId);
    const ahead = typeof session.eventCount === "number" ? session.eventCount > last + 1 : true;
    if (!ahead) {
      this.publish({ skipped: this.status.skipped + 1 });
      return;
    }
    let handle;
    try {
      handle = await this.options.persistence.open(sessionId, "read");
      const inherited = Number.isSafeInteger(handle.inheritedEventCount) && (handle.inheritedEventCount ?? 0) > 0 ? handle.inheritedEventCount : 0;
      const offset = Math.max(last + 1, inherited);
      if (inherited > 0 && inherited > last + 1) this.publish({ inherited: this.status.inherited + 1 });
      const result = await handle.read(offset);
      for (const event of result.events) {
        if (Number.isFinite(event.seq) && event.seq < offset) continue;
        this.options.onEvent(sessionId, event);
        this.publish({ events: this.status.events + 1 });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.options.log?.(`historical scan skipped ${sessionId}: ${message}`);
    } finally {
      if (handle !== void 0) {
        try {
          await handle.close();
        } catch {
        }
      }
    }
    this.publish({ sessions: this.status.sessions + 1 });
  }
};

// src/host/collector.ts
var Collector = class {
  routes = /* @__PURE__ */ new Map();
  maxSessions;
  constructor(options = {}) {
    const max = options.maxSessions ?? 512;
    this.maxSessions = Number.isFinite(max) && max > 0 ? Math.floor(max) : 512;
  }
  /** Remember one session's effective request route. */
  remember(sessionId, route) {
    if (route.model === "" || route.model === "unknown") return;
    if (!this.routes.has(sessionId) && this.routes.size >= this.maxSessions) {
      const oldest = this.routes.keys().next().value;
      if (oldest !== void 0) this.routes.delete(oldest);
    }
    this.routes.set(sessionId, route);
  }
  /** Forget one session's fallback route. */
  forget(sessionId) {
    if (typeof sessionId === "string") this.routes.delete(sessionId);
  }
  /** Turn one committed session event into a sample, if it carries usage. */
  observe(session, event) {
    const sessionId = session !== void 0 && typeof session.id === "string" ? session.id : "";
    if (sessionId === "" || event === void 0) return null;
    if (event.type === "request/header") {
      const route2 = routeOf(event);
      if (route2 !== null) this.remember(sessionId, route2);
      return null;
    }
    const draft = sampleDraftOf(event);
    if (draft === null) return null;
    const named = routeOf(event);
    if (named !== null) this.remember(sessionId, named);
    const route = named ?? this.routes.get(sessionId) ?? { provider: "unknown", model: "unknown" };
    const kind = draft.kind;
    const sample = makeSample({
      sessionId,
      seq: event.seq,
      time: event.time,
      key: draft.key,
      kind,
      provider: route.provider,
      model: route.model,
      usage: draft.usage
    });
    return sample === null ? null : { sample };
  }
};

// src/host/config.ts
import os from "node:os";
import path2 from "node:path";

// src/host/pricing.ts
var TOKENS_PER_MILLION = 1e6;
var CATALOG_UPDATED_AT = "2026-08-23T00:00:00.000Z";
var SOURCE = {
  kind: "official",
  provider: "deepseek",
  url: "https://api-docs.deepseek.com/quick_start/pricing/"
};
var TIME_BAND_V1_FROM = "2026-08-16T16:00:00.000Z";
var WEEKDAY_SCHEDULE_FROM = "2026-08-22T16:00:00.000Z";
var SHANGHAI_WINDOWS = [
  ["09:00", "12:00"],
  ["14:00", "18:00"]
];
function prices(input, cacheRead, output, cacheWrite = null) {
  return { input, cacheRead, cacheWrite, output };
}
function flatRule(input) {
  return {
    id: input.id,
    providerFamily: "deepseek",
    model: input.model,
    currency: "USD",
    ...input.effectiveTo === void 0 ? {} : { effectiveTo: input.effectiveTo },
    pricing: { flat: input.unit },
    schedule: null,
    source: { ...SOURCE },
    updatedAt: CATALOG_UPDATED_AT
  };
}
function timeBandRule(input) {
  return {
    id: input.id,
    providerFamily: "deepseek",
    model: input.model,
    currency: "USD",
    effectiveFrom: input.effectiveFrom,
    ...input.effectiveTo === void 0 ? {} : { effectiveTo: input.effectiveTo },
    pricing: { offPeak: input.offPeak, peak: input.peak },
    schedule: {
      timezone: "Asia/Shanghai",
      peakDays: input.peakDays,
      peakWindows: SHANGHAI_WINDOWS,
      otherwise: "offPeak"
    },
    source: { ...SOURCE },
    updatedAt: CATALOG_UPDATED_AT
  };
}
var DEEPSEEK_PRICING_RULES = [
  flatRule({
    id: "deepseek-v4-flash-usd-flat-before-2026-08-16",
    model: "deepseek-v4-flash",
    effectiveTo: TIME_BAND_V1_FROM,
    unit: prices(0.14, 28e-4, 0.28)
  }),
  flatRule({
    id: "deepseek-v4-pro-usd-flat-before-2026-08-16",
    model: "deepseek-v4-pro",
    effectiveTo: TIME_BAND_V1_FROM,
    unit: prices(0.435, 3625e-6, 0.87)
  }),
  timeBandRule({
    id: "deepseek-v4-flash-usd-time-band-v1",
    model: "deepseek-v4-flash",
    effectiveFrom: TIME_BAND_V1_FROM,
    effectiveTo: WEEKDAY_SCHEDULE_FROM,
    peakDays: [0, 1, 2, 3, 4, 5, 6],
    offPeak: prices(0.22, 7e-3, 0.66),
    peak: prices(0.44, 0.014, 1.32)
  }),
  timeBandRule({
    id: "deepseek-v4-pro-usd-time-band-v1",
    model: "deepseek-v4-pro",
    effectiveFrom: TIME_BAND_V1_FROM,
    effectiveTo: WEEKDAY_SCHEDULE_FROM,
    peakDays: [0, 1, 2, 3, 4, 5, 6],
    offPeak: prices(0.66, 0.022, 1.98),
    peak: prices(1.32, 0.044, 3.96)
  }),
  timeBandRule({
    id: "deepseek-v4-flash-usd-weekday-schedule",
    model: "deepseek-v4-flash",
    effectiveFrom: WEEKDAY_SCHEDULE_FROM,
    peakDays: [1, 2, 3, 4, 5],
    offPeak: prices(0.22, 7e-3, 0.66),
    peak: prices(0.44, 0.014, 1.32)
  }),
  timeBandRule({
    id: "deepseek-v4-pro-usd-weekday-schedule",
    model: "deepseek-v4-pro",
    effectiveFrom: WEEKDAY_SCHEDULE_FROM,
    peakDays: [1, 2, 3, 4, 5],
    offPeak: prices(0.66, 0.022, 1.98),
    peak: prices(1.32, 0.044, 3.96)
  })
];
var DEFAULT_MODEL_ALIASES = {
  "deepseek-flash": "deepseek-v4-flash",
  "deepseek-pro": "deepseek-v4-pro"
};
var DEFAULT_PRICED_PROVIDERS = [
  "deepseek",
  "deepseek-official",
  "deepseek-account"
];
function timestampOf(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const normalized = value.trim();
    if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized)) return null;
    const parsed = Date.parse(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
function boundaryOf(value, fallback) {
  if (value === void 0) return fallback;
  const timestamp = timestampOf(value);
  if (timestamp === null) throw new Error(`invalid pricing boundary: ${value}`);
  return timestamp;
}
function minuteOf(clock) {
  const match = /^(\d{2}):(\d{2})$/.exec(clock);
  if (match === null) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}
function isEffective(rule, at) {
  if (at < boundaryOf(rule.effectiveFrom, -Infinity)) return false;
  if (at >= boundaryOf(rule.effectiveTo, Infinity)) return false;
  return true;
}
function validateRules(rules) {
  if (!Array.isArray(rules)) throw new Error("pricing rules must be an array");
  const ids = /* @__PURE__ */ new Set();
  for (const [index, rule] of rules.entries()) {
    const label = `pricing.rules[${index}]`;
    if (rule === null || typeof rule !== "object") throw new Error(`${label} must be an object`);
    if (typeof rule.id !== "string" || rule.id === "" || ids.has(rule.id)) throw new Error(`${label}.id must be unique`);
    ids.add(rule.id);
    if (typeof rule.model !== "string" || rule.model === "") throw new Error(`${label}.model is required`);
    if (typeof rule.currency !== "string" || !/^[A-Z]{3}$/.test(rule.currency)) throw new Error(`${label}.currency is invalid`);
    if (rule.schedule === null) {
      if (!("flat" in rule.pricing)) throw new Error(`${label}.pricing must be flat without a schedule`);
    } else if (!("peak" in rule.pricing) || !("offPeak" in rule.pricing)) {
      throw new Error(`${label}.pricing must carry peak and offPeak with a schedule`);
    }
    boundaryOf(rule.effectiveFrom, -Infinity);
    boundaryOf(rule.effectiveTo, Infinity);
  }
}
function zonedClock(timestamp, timezone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const parts = formatter.formatToParts(new Date(timestamp));
  const get = (type) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdays = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    weekday: weekdays[get("weekday")] ?? -1,
    minute: Number(get("hour")) * 60 + Number(get("minute"))
  };
}
function unitPricesAt(rule, at) {
  if (rule.schedule === null) {
    return "flat" in rule.pricing ? rule.pricing.flat : null;
  }
  const clock = zonedClock(at, rule.schedule.timezone);
  const inPeakDay = rule.schedule.peakDays.includes(clock.weekday);
  const inPeakWindow = rule.schedule.peakWindows.some(([start, end]) => {
    const from2 = minuteOf(start);
    const to = minuteOf(end);
    return from2 !== null && to !== null && clock.minute >= from2 && clock.minute < to;
  });
  if ("peak" in rule.pricing && "offPeak" in rule.pricing) {
    return inPeakDay && inPeakWindow ? rule.pricing.peak : rule.pricing.offPeak;
  }
  return null;
}
function priceBuckets(unit, buckets) {
  const components = [
    [buckets.input, unit.input],
    [buckets.cacheRead, unit.cacheRead],
    [buckets.cacheWrite, unit.cacheWrite],
    [buckets.output, unit.output]
  ];
  let total = 0;
  for (const [tokens, price] of components) {
    if (tokens === 0) continue;
    if (price === null) return null;
    total += tokens / TOKENS_PER_MILLION * price;
  }
  return total;
}
function createPricer(options = {}, warn2 = () => {
}) {
  const userRules = options.rules ?? [];
  if (userRules.length > 0) {
    try {
      validateRules(userRules);
    } catch (error) {
      warn2(`ignoring invalid pricing.rules: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const validUserRules = userRules.length > 0 ? userRules : [];
  const userIds = new Set(validUserRules.map((rule) => rule.id));
  const rules = [...DEEPSEEK_PRICING_RULES.filter((rule) => !userIds.has(rule.id)), ...validUserRules];
  const aliases = { ...DEFAULT_MODEL_ALIASES, ...options.aliases ?? {} };
  const providers = new Set(options.providers ?? DEFAULT_PRICED_PROVIDERS);
  function estimate(sample) {
    const buckets = sample.buckets;
    if (buckets.input + buckets.output + buckets.cacheRead + buckets.cacheWrite <= 0) return { counted: false };
    if (!providers.has(sample.provider)) return { counted: true, complete: false };
    const model = aliases[sample.model] ?? sample.model;
    const at = sample.time;
    const candidates = rules.filter((rule2) => rule2.model === model && isEffective(rule2, at));
    if (candidates.length === 0) return { counted: true, complete: false };
    if (candidates.length > 1) {
      return { counted: true, complete: false };
    }
    const rule = candidates[0];
    const unit = unitPricesAt(rule, at);
    if (unit === null) return { counted: true, complete: false };
    const amount = priceBuckets(unit, buckets);
    if (amount === null) return { counted: true, complete: false };
    return { counted: true, complete: true, amount, currency: rule.currency, ruleId: rule.id };
  }
  return {
    estimate,
    rules,
    catalogUpdatedAt: CATALOG_UPDATED_AT
  };
}

// src/host/config.ts
var VOLATILE_WRITE = /* @__PURE__ */ Symbol.for("cosmokit.volatile.write");
function isVolatileField(value) {
  return typeof value === "object" && value !== null && VOLATILE_WRITE in value;
}
function unwrapField(value) {
  return isVolatileField(value) ? value.get() : value;
}
var DEFAULT_REFRESH_MS = 15e3;
var DEFAULT_SESSION_LIMIT = 12;
var DEFAULT_RECENT_LIMIT = 200;
function dataDirectory(env = process.env, home = os.homedir()) {
  const configured = typeof env.DSH_HOME === "string" ? env.DSH_HOME.trim() : "";
  const root = configured.length > 0 ? configured : path2.join(home, ".dsh");
  return path2.join(root, "token-usage-statistic");
}
function defaultDataFile(env = process.env, home = os.homedir()) {
  return path2.join(dataDirectory(env, home), "usage.jsonl");
}
function stringRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  const result = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof key === "string" && key.length > 0 && typeof entry === "string" && entry.length > 0) result[key] = entry;
  }
  return result;
}
function resolveConfig(input) {
  const config = input !== null && typeof input === "object" ? input : {};
  const dataFile = typeof config.dataFile === "string" && config.dataFile.trim().length > 0 ? config.dataFile.trim() : "";
  const refresh = Number(config.refreshMs);
  const sessions = Number(config.sessionLimit);
  const recent = Number(config.recentLimit);
  const pricing = config.pricing !== null && typeof config.pricing === "object" ? config.pricing : {};
  const rules = Array.isArray(pricing.rules) ? pricing.rules : [];
  const providers = Array.isArray(pricing.providers) ? pricing.providers.filter((entry) => typeof entry === "string" && entry.length > 0) : [];
  const rawAccounts = unwrapField(config.accounts);
  const accountsRaw = rawAccounts !== null && typeof rawAccounts === "object" ? rawAccounts : {};
  const accountRefresh = Number(accountsRaw.refreshMs);
  const accountTimeout = Number(accountsRaw.timeoutMs);
  const sourcesRaw = accountsRaw.sources !== null && typeof accountsRaw.sources === "object" ? accountsRaw.sources : {};
  const providersRaw = accountsRaw.providers !== null && typeof accountsRaw.providers === "object" ? accountsRaw.providers : {};
  return {
    dataFile,
    refreshMs: Number.isFinite(refresh) && refresh >= 3e3 ? Math.floor(refresh) : DEFAULT_REFRESH_MS,
    sessionLimit: Number.isFinite(sessions) && sessions > 0 ? Math.min(Math.floor(sessions), 100) : DEFAULT_SESSION_LIMIT,
    recentLimit: Number.isFinite(recent) && recent >= 0 ? Math.min(Math.floor(recent), 5e3) : DEFAULT_RECENT_LIMIT,
    backfill: config.backfill === void 0 ? true : config.backfill !== false,
    modelAliases: { ...DEFAULT_MODEL_ALIASES, ...stringRecord(config.modelAliases) },
    pricingRules: rules,
    pricedProviders: providers.length > 0 ? providers : [...DEFAULT_PRICED_PROVIDERS],
    accounts: {
      enabled: accountsRaw.enabled === void 0 ? true : accountsRaw.enabled !== false,
      refreshMs: Number.isFinite(accountRefresh) && accountRefresh >= 6e4 ? Math.min(Math.floor(accountRefresh), 864e5) : 6e5,
      timeoutMs: Number.isFinite(accountTimeout) && accountTimeout >= 1e3 ? Math.min(Math.floor(accountTimeout), 6e4) : 15e3,
      monitors: readMonitors(accountsRaw.monitors),
      sources: resolveAccountSources(sourcesRaw),
      providers: resolveProviderSwitches(providersRaw)
    },
    budgets: resolveBudgetConfig(config.budgets)
  };
}
function resolveAccountSources(raw) {
  return {
    desktopAccount: raw.desktopAccount === void 0 ? true : raw.desktopAccount !== false,
    officialApi: raw.officialApi === void 0 ? true : raw.officialApi !== false,
    providers: raw.providers === void 0 ? true : raw.providers !== false,
    monitors: raw.monitors === void 0 ? true : raw.monitors !== false
  };
}
function resolveProviderSwitches(raw) {
  const result = {};
  for (const [id, value] of Object.entries(raw)) {
    if (typeof id === "string" && id.length > 0) result[id] = value !== false;
  }
  return result;
}

// src/host/ledger.ts
import { appendFile, mkdir as mkdir2, readFile as readFile2, stat } from "node:fs/promises";
import path3 from "node:path";
async function loadLedger(file) {
  let text;
  try {
    text = await readFile2(file, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") {
      return { records: [], bytes: 0, lines: 0, skipped: 0 };
    }
    throw error;
  }
  const records = [];
  let lines = 0;
  let skipped = 0;
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    lines += 1;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) records.push(parsed);
      else skipped += 1;
    } catch {
      skipped += 1;
    }
  }
  return { records, bytes: Buffer.byteLength(text), lines, skipped };
}
var LedgerWriter = class {
  file;
  queue = Promise.resolve(true);
  onError;
  bytes = 0;
  writes = 0;
  error;
  constructor(file, options = {}) {
    this.file = file;
    this.onError = options.onError;
  }
  /** Queue one sample. */
  append(record) {
    let line;
    try {
      line = `${JSON.stringify(record)}
`;
    } catch (error) {
      this.error = error;
      this.onError?.(error);
      return Promise.resolve(false);
    }
    const next = this.queue.then(async () => {
      await mkdir2(path3.dirname(this.file), { recursive: true });
      await appendFile(this.file, line, "utf8");
      this.bytes += Buffer.byteLength(line);
      this.writes += 1;
      return true;
    });
    this.queue = next.catch((error) => {
      this.error = error;
      this.onError?.(error);
      return false;
    });
    return this.queue;
  }
  /** Wait for every queued append; returns whether all succeeded. */
  async flush() {
    await this.queue;
    return this.error === void 0;
  }
};

// src/host/sessionNames.ts
var SessionNameService = class _SessionNameService {
  static TTL_MS = 3e4;
  workspaceRegistry;
  sessionQuery;
  log;
  workspaceBySession = /* @__PURE__ */ new Map();
  nameBySession = /* @__PURE__ */ new Map();
  lastRefreshAt = 0;
  refreshing = null;
  constructor(config = {}) {
    this.workspaceRegistry = config.workspaceRegistry;
    this.sessionQuery = config.sessionQuery;
    this.log = config.log ?? (() => {
    });
  }
  /** Late-binding helper: services may become available after activation. */
  setSources(config) {
    this.workspaceRegistry = config.workspaceRegistry;
    this.sessionQuery = config.sessionQuery;
  }
  /** Refresh workspace and title information for a set of session ids. */
  async refresh(sessionIds) {
    this.refreshWorkspaces();
    if (sessionIds.length === 0) return;
    if (Date.now() - this.lastRefreshAt < _SessionNameService.TTL_MS) return;
    if (this.refreshing !== null) return this.refreshing;
    this.refreshing = this.refreshTitles(sessionIds).finally(() => {
      this.lastRefreshAt = Date.now();
      this.refreshing = null;
    });
    return this.refreshing;
  }
  refreshWorkspaces() {
    if (this.workspaceRegistry === void 0) return;
    try {
      const next = /* @__PURE__ */ new Map();
      for (const workspace of this.workspaceRegistry.list()) {
        for (const sessionId of workspace.sessionIds) next.set(sessionId, workspace.title);
      }
      this.workspaceBySession = next;
    } catch (error) {
      this.log(`workspace list failed: ${describeError(error)}`);
    }
  }
  async refreshTitles(sessionIds) {
    if (this.sessionQuery === void 0) return;
    try {
      const results = await this.sessionQuery.readTitleSnapshots(sessionIds);
      for (const result of results) {
        if (result.status !== "fulfilled") continue;
        const title = result.value?.title?.title;
        if (typeof title === "string" && title.length > 0) {
          this.nameBySession.set(result.sessionId, title);
        }
      }
    } catch (error) {
      this.log(`session title query failed: ${describeError(error)}`);
    }
  }
  get(sessionId) {
    return {
      name: this.nameBySession.get(sessionId),
      workspace: this.workspaceBySession.get(sessionId)
    };
  }
};
function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}

// src/host/store.ts
function modelKeyOf(provider, model) {
  return `${provider}/${model}`;
}
function splitModelKey(key) {
  const slash = key.indexOf("/");
  if (slash <= 0 || slash === key.length - 1) return { provider: "unknown", model: key };
  return { provider: key.slice(0, slash), model: key.slice(slash + 1) };
}
function shiftBuckets(target, source, sign) {
  target.input += sign * source.input;
  target.output += sign * source.output;
  target.cacheRead += sign * source.cacheRead;
  target.cacheWrite += sign * source.cacheWrite;
}
function resolveRange(days, now) {
  if (days === null) return null;
  const requested = Math.floor(Number(days));
  if (!Number.isFinite(requested) || requested <= 0) return null;
  const window = Math.min(requested, 3650);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (window - 1));
  return { days: window, from: dayKey(start.getTime()), to: dayKey(now) };
}
var DEFAULT_BUDGETS = {
  currency: "USD",
  daily: { limit: null, currency: "USD", spend: 0, percent: null, costComplete: true, level: null },
  monthly: { limit: null, currency: "USD", spend: 0, percent: null, costComplete: true, level: null }
};
function totalsOf(buckets, calls) {
  return {
    calls,
    input: buckets.input,
    output: buckets.output,
    cacheRead: buckets.cacheRead,
    cacheWrite: buckets.cacheWrite,
    tokens: totalTokens(buckets),
    cacheHitRate: cacheHitRate(buckets)
  };
}
var UsageStore = class {
  pricer;
  recentLimit;
  samples = /* @__PURE__ */ new Map();
  days = /* @__PURE__ */ new Map();
  sessions = /* @__PURE__ */ new Map();
  maxSeq = /* @__PURE__ */ new Map();
  recent = [];
  updatedAt = 0;
  skipped = 0;
  replaced = 0;
  constructor(options) {
    this.pricer = options.pricer;
    this.recentLimit = Number.isFinite(options.recentLimit) && (options.recentLimit ?? 0) >= 0 ? Math.floor(options.recentLimit ?? 200) : 200;
  }
  /** Fold one untrusted ledger line or collector sample. */
  apply(raw) {
    const sample = sanitizeSample(raw);
    if (sample === null) {
      this.skipped += 1;
      return false;
    }
    const key = `${sample.sessionId}#${sample.sampleKey}`;
    const previous = this.samples.get(key);
    if (previous !== void 0 && sample.seq < previous.seq) return false;
    if (previous !== void 0 && this.isSameReport(previous, sample)) return false;
    const cost = this.pricer.estimate(sample);
    if (previous !== void 0) {
      this.mutate(previous, -1);
      this.replaced += 1;
      this.removeRecent(key);
    }
    const stored = { ...sample, cost };
    this.samples.set(key, stored);
    this.mutate(stored, 1);
    this.pushRecent(stored);
    const previousSeq = this.maxSeq.get(sample.sessionId) ?? -1;
    if (sample.seq > previousSeq) this.maxSeq.set(sample.sessionId, sample.seq);
    if (sample.time > this.updatedAt) this.updatedAt = sample.time;
    return true;
  }
  /** Fold many lines; returns how many were accepted. */
  applyAll(raws) {
    let accepted = 0;
    for (const raw of raws) if (this.apply(raw)) accepted += 1;
    return accepted;
  }
  /** Highest accepted seq per session, for incremental historical scans. */
  lastSeqBySession() {
    return new Map(this.maxSeq);
  }
  /** Highest accepted seq for one session (-1 when nothing was seen). */
  lastSeq(sessionId) {
    return this.maxSeq.get(sessionId) ?? -1;
  }
  /** Every session id currently known to the fold. */
  sessionIds() {
    return [...this.sessions.keys()];
  }
  /** How many lines were rejected and how many were replaced. */
  diagnostics() {
    return { skipped: this.skipped, replaced: this.replaced };
  }
  isSameReport(left, right) {
    return left.seq === right.seq && left.time === right.time && left.buckets.input === right.buckets.input && left.buckets.output === right.buckets.output && left.buckets.cacheRead === right.buckets.cacheRead && left.buckets.cacheWrite === right.buckets.cacheWrite;
  }
  /** Add (`1`) or subtract (`-1`) one sample from every fold it touches. */
  mutate(sample, sign) {
    const day = this.ensureDay(sample.day);
    shiftBuckets(day.buckets, sample.buckets, sign);
    day.calls += sign;
    applyCostSample(day.cost, sample.cost, sign);
    const model = this.ensureModel(day, sample);
    shiftBuckets(model.buckets, sample.buckets, sign);
    model.calls += sign;
    applyCostSample(model.cost, sample.cost, sign);
    let sessionDay = day.sessions.get(sample.sessionId);
    if (sessionDay === void 0) {
      sessionDay = { buckets: emptyBuckets(), cost: createCostAccumulator(), calls: 0, lastAt: sample.time };
      day.sessions.set(sample.sessionId, sessionDay);
    }
    shiftBuckets(sessionDay.buckets, sample.buckets, sign);
    sessionDay.calls += sign;
    sessionDay.lastAt = Math.max(sessionDay.lastAt, sample.time);
    applyCostSample(sessionDay.cost, sample.cost, sign);
    let session = this.sessions.get(sample.sessionId);
    if (session === void 0) {
      session = {
        buckets: emptyBuckets(),
        cost: createCostAccumulator(),
        calls: 0,
        firstAt: sample.time,
        lastAt: sample.time,
        models: /* @__PURE__ */ new Map()
      };
      this.sessions.set(sample.sessionId, session);
    }
    shiftBuckets(session.buckets, sample.buckets, sign);
    session.calls += sign;
    applyCostSample(session.cost, sample.cost, sign);
    session.firstAt = Math.min(session.firstAt, sample.time);
    session.lastAt = Math.max(session.lastAt, sample.time);
    const key = modelKeyOf(sample.provider, sample.model);
    const count2 = (session.models.get(key) ?? 0) + sign;
    if (count2 <= 0) session.models.delete(key);
    else session.models.set(key, count2);
    this.prune(day, sample, sign);
  }
  prune(day, sample, sign) {
    if (sign > 0) return;
    const model = day.models.get(modelKeyOf(sample.provider, sample.model));
    if (model !== void 0 && model.calls <= 0) day.models.delete(modelKeyOf(sample.provider, sample.model));
    const sessionDay = day.sessions.get(sample.sessionId);
    if (sessionDay !== void 0 && sessionDay.calls <= 0) day.sessions.delete(sample.sessionId);
    const session = this.sessions.get(sample.sessionId);
    if (session !== void 0 && session.calls <= 0) this.sessions.delete(sample.sessionId);
    if (day.calls <= 0 && day.models.size === 0) this.days.delete(day.day);
  }
  ensureDay(day) {
    let entry = this.days.get(day);
    if (entry === void 0) {
      entry = {
        day,
        buckets: emptyBuckets(),
        cost: createCostAccumulator(),
        calls: 0,
        models: /* @__PURE__ */ new Map(),
        sessions: /* @__PURE__ */ new Map()
      };
      this.days.set(day, entry);
    }
    return entry;
  }
  ensureModel(day, sample) {
    const key = modelKeyOf(sample.provider, sample.model);
    let entry = day.models.get(key);
    if (entry === void 0) {
      entry = { buckets: emptyBuckets(), cost: createCostAccumulator(), calls: 0 };
      day.models.set(key, entry);
    }
    return entry;
  }
  pushRecent(sample) {
    if (this.recentLimit <= 0) return;
    this.recent.push(sample);
    const overflow = this.recent.length - this.recentLimit;
    if (overflow > 0) this.recent.splice(0, overflow);
  }
  removeRecent(key) {
    const index = this.recent.findIndex((sample) => `${sample.sessionId}#${sample.sampleKey}` === key);
    if (index >= 0) this.recent.splice(index, 1);
  }
  /** Merge the cost accumulators of every day inside the inclusive range. */
  costBetween(from2, to) {
    const accumulator = createCostAccumulator();
    for (const [day, entry] of this.days) {
      if (day < from2 || day > to) continue;
      mergeCost(accumulator, entry.cost);
    }
    return accumulator;
  }
  /** Flatten every day/model fold into export rows. */
  dailyRows() {
    const rows = [];
    for (const [day, entry] of this.days) {
      for (const [key, model] of entry.models) {
        const { provider, model: modelId } = splitModelKey(key);
        rows.push({
          day,
          provider,
          model: modelId,
          ...totalsOf(model.buckets, model.calls),
          cost: renderCost(model.cost)
        });
      }
    }
    rows.sort(
      (left, right) => (left.day < right.day ? 1 : left.day > right.day ? -1 : 0) || left.provider.localeCompare(right.provider) || left.model.localeCompare(right.model)
    );
    return rows;
  }
  /** Flatten every all-time session fold into export rows. */
  sessionRows() {
    const rows = [];
    for (const [sessionId, session] of this.sessions) {
      const models = [...session.models.keys()];
      const providers = [...new Set(models.map((key) => splitModelKey(key).provider))].sort();
      rows.push({
        sessionId,
        providers,
        models: models.sort(),
        ...totalsOf(session.buckets, session.calls),
        cost: renderCost(session.cost),
        firstAt: session.firstAt,
        lastAt: session.lastAt
      });
    }
    rows.sort((left, right) => right.tokens - left.tokens || right.calls - left.calls);
    return rows;
  }
  /** Per-day detail view for the chart and drill-down tables. */
  dailyDetails(options = {}) {
    const now = options.now ?? Date.now();
    const requestedDays = options.days === void 0 ? 30 : options.days;
    const range = resolveRange(requestedDays, now);
    const sessionLimit = Math.max(0, Math.floor(options.sessionLimit ?? 12));
    const days = [];
    for (const [day, entry] of this.days) {
      if (range !== null && day < range.from) continue;
      const models = [];
      for (const [key, model] of entry.models) {
        const { provider, model: modelId } = splitModelKey(key);
        models.push({
          key,
          provider,
          model: modelId,
          ...totalsOf(model.buckets, model.calls),
          cost: renderCost(model.cost)
        });
      }
      models.sort((left, right) => right.tokens - left.tokens || left.model.localeCompare(right.model));
      const sessions = [];
      for (const [sessionId, session] of entry.sessions) {
        const record = this.sessions.get(sessionId);
        const names = options.sessionNames?.get(sessionId);
        sessions.push({
          sessionId,
          name: names?.name ?? null,
          workspace: names?.workspace ?? null,
          ...totalsOf(session.buckets, session.calls),
          firstAt: record?.firstAt ?? session.lastAt,
          lastAt: record?.lastAt ?? session.lastAt,
          cost: renderCost(session.cost),
          models: record === void 0 ? [] : [...record.models.keys()].sort()
        });
      }
      sessions.sort((left, right) => right.tokens - left.tokens || right.calls - left.calls);
      const limitedSessions = sessions.slice(0, sessionLimit);
      days.push({
        day,
        ...totalsOf(entry.buckets, entry.calls),
        cost: renderCost(entry.cost),
        sessions: limitedSessions,
        models
      });
    }
    days.sort((left, right) => left.day < right.day ? 1 : left.day > right.day ? -1 : 0);
    return {
      schemaVersion: 2,
      generatedAt: now,
      range: range === null ? { days: null, from: null, to: null } : range,
      days
    };
  }
  /** The pricing catalog's own version string. */
  pricingCatalogUpdatedAt() {
    return this.pricer.catalogUpdatedAt;
  }
  /** Build the JSON payload the panel consumes. */
  snapshot(options = {}) {
    const now = options.now ?? Date.now();
    const requestedDays = options.days === void 0 ? 30 : options.days;
    const range = resolveRange(requestedDays, now);
    const sessionLimit = Math.max(0, Math.floor(options.sessionLimit ?? 12));
    const recentLimit = Math.max(0, Math.floor(options.recentLimit ?? 20));
    const buckets = emptyBuckets();
    let calls = 0;
    const totalCost = createCostAccumulator();
    const models = /* @__PURE__ */ new Map();
    const sessions = /* @__PURE__ */ new Map();
    const byDay = [];
    for (const [day, entry] of this.days) {
      if (range !== null && day < range.from) continue;
      shiftBuckets(buckets, entry.buckets, 1);
      calls += entry.calls;
      mergeCost(totalCost, entry.cost);
      byDay.push({
        day,
        ...totalsOf(entry.buckets, entry.calls),
        cost: renderCost(entry.cost)
      });
      for (const [key, model] of entry.models) {
        let target = models.get(key);
        if (target === void 0) {
          target = { buckets: emptyBuckets(), cost: createCostAccumulator(), calls: 0 };
          models.set(key, target);
        }
        shiftBuckets(target.buckets, model.buckets, 1);
        target.calls += model.calls;
        mergeCost(target.cost, model.cost);
      }
      for (const [sessionId, session] of entry.sessions) {
        let target = sessions.get(sessionId);
        if (target === void 0) {
          target = { buckets: emptyBuckets(), cost: createCostAccumulator(), calls: 0, lastAt: session.lastAt };
          sessions.set(sessionId, target);
        }
        shiftBuckets(target.buckets, session.buckets, 1);
        target.calls += session.calls;
        target.lastAt = Math.max(target.lastAt, session.lastAt);
        mergeCost(target.cost, session.cost);
      }
    }
    byDay.sort((left, right) => left.day < right.day ? 1 : left.day > right.day ? -1 : 0);
    const modelViews = [];
    for (const [key, model] of models) {
      const { provider, model: modelId } = splitModelKey(key);
      modelViews.push({
        key,
        provider,
        model: modelId,
        ...totalsOf(model.buckets, model.calls),
        cost: renderCost(model.cost)
      });
    }
    modelViews.sort((left, right) => right.tokens - left.tokens || right.calls - left.calls || left.key.localeCompare(right.key));
    const grouped = /* @__PURE__ */ new Map();
    for (const [key, model] of models) {
      const { provider, model: modelId } = splitModelKey(key);
      let entry = grouped.get(provider);
      if (entry === void 0) {
        entry = { buckets: emptyBuckets(), cost: createCostAccumulator(), calls: 0, models: [] };
        grouped.set(provider, entry);
      }
      shiftBuckets(entry.buckets, model.buckets, 1);
      entry.calls += model.calls;
      mergeCost(entry.cost, model.cost);
      entry.models.push({
        key,
        provider,
        model: modelId,
        ...totalsOf(model.buckets, model.calls),
        cost: renderCost(model.cost)
      });
    }
    const byProvider = [...grouped.entries()].map(([provider, entry]) => ({
      provider,
      ...totalsOf(entry.buckets, entry.calls),
      cost: renderCost(entry.cost),
      models: entry.models.sort((left, right) => right.tokens - left.tokens || left.model.localeCompare(right.model))
    })).sort((left, right) => right.tokens - left.tokens || left.provider.localeCompare(right.provider));
    const sessionViews = [];
    for (const [sessionId, session] of sessions) {
      const record = this.sessions.get(sessionId);
      const names = options.sessionNames?.get(sessionId);
      sessionViews.push({
        sessionId,
        name: names?.name ?? null,
        workspace: names?.workspace ?? null,
        calls: session.calls,
        input: session.buckets.input,
        output: session.buckets.output,
        cacheRead: session.buckets.cacheRead,
        cacheWrite: session.buckets.cacheWrite,
        tokens: totalTokens(session.buckets),
        cacheHitRate: cacheHitRate(session.buckets),
        firstAt: record?.firstAt ?? session.lastAt,
        lastAt: record?.lastAt ?? session.lastAt,
        cost: renderCost(session.cost),
        models: record === void 0 ? [] : [...record.models.keys()].sort()
      });
    }
    sessionViews.sort((left, right) => right.tokens - left.tokens || right.calls - left.calls);
    const limitedSessions = sessionViews.slice(0, sessionLimit);
    const recent = this.recent.filter((sample) => range === null || sample.day >= range.from).sort((left, right) => right.time - left.time).slice(0, recentLimit).map((sample) => ({
      time: sample.time,
      sessionId: sample.sessionId,
      provider: sample.provider,
      model: sample.model,
      calls: 1,
      input: sample.buckets.input,
      output: sample.buckets.output,
      cacheRead: sample.buckets.cacheRead,
      cacheWrite: sample.buckets.cacheWrite,
      tokens: totalTokens(sample.buckets),
      cacheHitRate: cacheHitRate(sample.buckets),
      cost: renderSampleCost(sample.cost)
    }));
    const totalCostRender = renderCost(totalCost);
    return {
      schemaVersion: 2,
      generatedAt: now,
      updatedAt: this.updatedAt,
      range: range === null ? { days: null, from: null, to: null } : range,
      totals: { ...totalsOf(buckets, calls), cost: totalCostRender },
      byProvider,
      byDay,
      sessions: limitedSessions,
      recent,
      counts: {
        samples: this.samples.size,
        sessions: this.sessions.size,
        days: this.days.size,
        models: modelViews.length,
        unpriced: totalCostRender.unpricedCalls
      },
      pricing: {
        ruleIds: totalCostRender.ruleIds,
        currency: totalCostRender.currency,
        catalogUpdatedAt: this.pricer.catalogUpdatedAt
      },
      budgets: options.budgets ?? DEFAULT_BUDGETS,
      backfill: options.backfill ?? {
        state: "idle",
        sessions: 0,
        events: 0,
        skipped: 0,
        inherited: 0,
        startedAt: null,
        finishedAt: null,
        error: null
      },
      config: { refreshMs: options.refreshMs ?? 15e3 }
    };
  }
};

// src/host/index.ts
var PACKAGE = "token-usage-statistic";
var accountSourcesSchema = Schema.object({
  desktopAccount: Schema.boolean().description("DSH Desktop \u5DF2\u767B\u5F55\u8D26\u6237\u7684\u4F59\u989D\u67E5\u8BE2").default(true),
  officialApi: Schema.boolean().description("\u5B98\u65B9 DeepSeek API Key \u7684\u4F59\u989D\u67E5\u8BE2").default(true),
  providers: Schema.boolean().description("llm-pi-ai \u53D1\u73B0\u7684\u5168\u90E8\u63D0\u4F9B\u5546\u4F59\u989D\u67E5\u8BE2").default(true),
  monitors: Schema.boolean().description("\u81EA\u5B9A\u4E49\u67E5\u8BE2\u63A5\u53E3\uFF08monitors\uFF09\u7684\u4F59\u989D\u67E5\u8BE2").default(true)
});
var Config = Schema.object({
  dataFile: Schema.string().description("\u8D26\u672C\u8DEF\u5F84\uFF1B\u7559\u7A7A\u4F7F\u7528 $DSH_HOME/token-usage-statistic/usage.jsonl").default(""),
  refreshMs: Schema.number().min(3e3).description("\u9762\u677F\u6570\u636E\u5237\u65B0\u95F4\u9694\uFF08\u6BEB\u79D2\uFF09").default(15e3),
  sessionLimit: Schema.number().min(1).max(100).description("\u4F1A\u8BDD\u5217\u8868\u6761\u6570\u4E0A\u9650").default(12),
  recentLimit: Schema.number().min(0).max(5e3).description("\u6700\u8FD1\u4F1A\u8BDD\u6761\u6570\u4E0A\u9650").default(200),
  backfill: Schema.boolean().description("\u542F\u52A8\u540E\u540E\u53F0\u56DE\u586B\u5386\u53F2\u7528\u91CF").default(true),
  modelAliases: Schema.dict(Schema.string()).description("\u6A21\u578B\u522B\u540D\u6620\u5C04").default({}),
  pricing: Schema.object({
    rules: Schema.array(Schema.any()).description("\u5B9A\u4EF7\u89C4\u5219").default([]),
    providers: Schema.array(Schema.string()).description("\u53C2\u4E0E\u8BA1\u4EF7\u7684\u63D0\u4F9B\u5546 id").default([])
  }).default({}),
  accounts: Schema.object({
    enabled: Schema.boolean().description("\u603B\u5F00\u5173\uFF1A\u5173\u95ED\u540E\u540E\u53F0\u4E0D\u67E5\u8BE2\u4EFB\u4F55\u4F59\u989D\uFF08\u624B\u52A8\u5237\u65B0\u4ECD\u53EF\u7528\uFF09").default(true),
    refreshMs: Schema.number().min(6e4).max(864e5).description("\u4F59\u989D\u67E5\u8BE2\u95F4\u9694\uFF08\u6BEB\u79D2\uFF0C\u9ED8\u8BA4 10 \u5206\u949F\uFF09").default(6e5),
    timeoutMs: Schema.number().min(1e3).max(6e4).description("\u5355\u6B21\u4F59\u989D\u67E5\u8BE2\u8D85\u65F6\uFF08\u6BEB\u79D2\uFF09").default(15e3),
    sources: accountSourcesSchema.default({}),
    providers: Schema.dict(Schema.boolean()).description('\u6309\u63D0\u4F9B\u5546\u5F00\u5173\uFF1Aid \u2192 \u662F\u5426\u67E5\u8BE2\uFF08\u7F3A\u7701=\u67E5\u8BE2\uFF09\uFF0C\u4F8B\u5982 { "moonshot": false }').default({}),
    monitors: Schema.array(Schema.dict(Schema.any())).description("\u81EA\u5B9A\u4E49\u67E5\u8BE2\u63A5\u53E3\u5217\u8868\uFF08\u63A8\u8350\u5728\u914D\u7F6E\u6587\u4EF6\u4E2D\u7F16\u8F91\uFF09").default([])
  }).description("\u8D26\u6237\u4F59\u989D\u67E5\u8BE2\uFF1A\u6765\u6E90/\u63D0\u4F9B\u5546\u5F00\u5173\u4E0E\u9891\u7387").default({}).volatile(),
  budgets: Schema.dict(Schema.any()).description("\u9884\u7B97\u914D\u7F6E\uFF08daily/monthly \u9650\u989D\u4E0E\u9608\u503C\uFF09").default({})
}).default({});
function warn(...values) {
  try {
    console.warn(`[${PACKAGE}]`, ...values);
  } catch {
  }
}
function describeError2(error) {
  return error instanceof Error ? error.message : String(error);
}
function settle(label, task) {
  if (task === void 0) return;
  void task.catch((error) => warn(`${label} failed:`, describeError2(error)));
}
function createActivationRecorder(dataFile) {
  const file = path4.join(path4.dirname(dataFile), "activation.json");
  return async (patch) => {
    try {
      await mkdir3(path4.dirname(file), { recursive: true });
      await writeFile2(file, `${JSON.stringify({ at: Date.now(), dataFile, ...patch }, null, 2)}
`, "utf8");
    } catch (error) {
      warn("activation receipt could not be written:", describeError2(error));
    }
  };
}
async function apply(ctx, config) {
  const settings = resolveConfig(config);
  const dataFile = settings.dataFile || defaultDataFile();
  const recordActivation = createActivationRecorder(dataFile);
  const pricer = createPricer(
    {
      rules: settings.pricingRules,
      aliases: settings.modelAliases,
      providers: settings.pricedProviders
    },
    (message) => warn(message)
  );
  const store = new UsageStore({ pricer, recentLimit: settings.recentLimit });
  const ledger = new LedgerWriter(dataFile, { onError: (error) => warn("ledger append failed:", describeError2(error)) });
  const collector = new Collector();
  const sessionNames = new SessionNameService({ log: (message) => warn(message) });
  let backfill;
  let registry;
  try {
    const loaded = await loadLedger(dataFile);
    store.applyAll(loaded.records);
    const diagnostics = store.diagnostics();
    if (loaded.skipped > 0) warn(`ignored ${loaded.skipped} unreadable ledger line(s) in ${dataFile}`);
    if (diagnostics.skipped > 0) warn(`ignored ${diagnostics.skipped} invalid ledger record(s)`);
  } catch (error) {
    warn("ledger could not be read, starting from an empty fold:", describeError2(error));
  }
  const ingest = (session, event) => {
    const collected = collector.observe(session, event);
    if (collected === null) return;
    if (!store.apply(collected.sample)) return;
    settle("ledger append", ledger.append(collected.sample));
  };
  ctx.effect(() => ctx.on("session/event", (session, event) => ingest(session, event)));
  ctx.effect(() => ctx.on("session/disposed", (session) => collector.forget(session?.id)));
  ctx.effect(
    () => ctx.on("settings/document-updated", (ns) => {
      if (ns !== PACKAGE) return;
      const next = resolveConfig(config);
      registry?.reconfigure(next.accounts);
    })
  );
  ctx.effect(() => () => {
    settle("ledger flush", ledger.flush());
  });
  ctx.inject(["webServer"], (scope) => {
    const server = scope.get("webServer");
    if (server === void 0 || typeof server.register !== "function") {
      warn("webServer is unavailable; the panel will report HTTP 404");
      return;
    }
    const handler = createHttpHandler({
      store,
      backfill: () => backfill?.getStatus() ?? IDLE_BACKFILL,
      accounts: () => registry?.snapshot() ?? emptyAccountsPayload(settings.accounts.refreshMs),
      budgets: (now) => budgetState(store, settings.budgets, now),
      refreshAccounts: () => {
        settle("account refresh", registry?.refresh());
      },
      refreshMs: settings.refreshMs,
      sessionNames
    });
    try {
      for (const route of Object.values(ROUTES)) {
        scope.effect(() => server.register({ kind: "exact", path: route, handler }));
      }
      let origin;
      try {
        origin = server.getOrigin?.();
      } catch {
        origin = void 0;
      }
      settle("activation receipt", recordActivation({ route: "registered", origin, paths: Object.values(ROUTES) }));
    } catch (error) {
      warn("web route registration failed:", describeError2(error));
      settle("activation receipt", recordActivation({ route: "failed", error: describeError2(error) }));
    }
  });
  ctx.inject(["workspaceRegistry", "sessionQuery"], (scope) => {
    try {
      sessionNames.setSources({
        workspaceRegistry: scope.get("workspaceRegistry"),
        sessionQuery: scope.get("sessionQuery")
      });
      settle("session names", sessionNames.refresh(store.sessionIds()));
    } catch (error) {
      warn("workspace/session-name services unavailable:", describeError2(error));
    }
  });
  ctx.inject(["settings", "credentials"], (scope) => {
    registry = new AccountRegistry({
      services: scope,
      dataDir: path4.dirname(dataFile),
      config: settings.accounts,
      version: "0.3.0",
      log: (message) => warn(message)
    });
    if (typeof registry.loadCache === "function") {
      settle("account cache", registry.loadCache());
    }
    scope.effect(() => registry?.start() ?? (() => {
    }));
  });
  if (settings.backfill) {
    ctx.inject(["sessionPersistence"], (scope) => {
      const persistence = scope.get("sessionPersistence");
      if (persistence === void 0) {
        warn("sessionPersistence is unavailable; only live usage will be recorded");
        return;
      }
      backfill = new Backfill({
        persistence,
        lastSeqOf: (sessionId) => store.lastSeq(sessionId),
        onEvent: (sessionId, event) => ingest({ id: sessionId }, event),
        log: warn
      });
      scope.effect(() => {
        const timer = setTimeout(() => {
          settle("backfill", backfill?.run());
        }, 1500);
        return () => clearTimeout(timer);
      });
    });
  }
}
export {
  Config,
  PACKAGE,
  apply
};
