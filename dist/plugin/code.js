"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // plugin/serializer.ts
  function isNonMixedNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }
  function serializeColor(raw) {
    if (!raw || typeof raw !== "object") return void 0;
    const obj = raw;
    if (typeof obj.r === "number" && typeof obj.g === "number" && typeof obj.b === "number") {
      return __spreadValues({
        r: obj.r,
        g: obj.g,
        b: obj.b
      }, typeof obj.a === "number" ? { a: obj.a } : {});
    }
    return void 0;
  }
  function serializePaints(raw) {
    var _a;
    if (!Array.isArray(raw)) return void 0;
    const result = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const p = item;
      if (p.visible === false) continue;
      const type = String((_a = p.type) != null ? _a : "");
      if (type === "SOLID") {
        const color = serializeColor(p.color);
        if (!color) continue;
        result.push({
          type: "SOLID",
          visible: true,
          opacity: typeof p.opacity === "number" ? p.opacity : 1,
          color
        });
      } else if (type === "IMAGE") {
        result.push({
          type: "IMAGE",
          visible: true,
          opacity: typeof p.opacity === "number" ? p.opacity : 1,
          imageHash: typeof p.imageHash === "string" ? p.imageHash : void 0,
          imageSrc: typeof p.imageSrc === "string" ? p.imageSrc : void 0,
          scaleMode: p.scaleMode === "FILL" || p.scaleMode === "FIT" || p.scaleMode === "CROP" || p.scaleMode === "TILE" ? p.scaleMode : void 0
        });
      } else if (type === "GRADIENT_LINEAR" && Array.isArray(p.gradientStops)) {
        const stops = p.gradientStops.map((st) => {
          if (!st || typeof st !== "object") return null;
          const s = st;
          const c = serializeColor(s.color);
          if (!c) return null;
          return {
            position: typeof s.position === "number" ? s.position : 0,
            color: c
          };
        }).filter((x) => x !== null);
        if (stops.length > 0) {
          result.push({
            type: "GRADIENT_LINEAR",
            visible: true,
            opacity: typeof p.opacity === "number" ? p.opacity : 1,
            gradientStops: stops
          });
        }
      }
    }
    return result.length > 0 ? result : void 0;
  }
  function serializeHyperlink(raw) {
    if (!raw) return void 0;
    if (typeof raw === "string") return raw;
    if (typeof raw === "object") {
      const obj = raw;
      if ((obj.type === "URL" || obj.type === "NODE") && typeof obj.value === "string") {
        return { type: obj.type, value: obj.value };
      }
    }
    return void 0;
  }
  function serializeLineHeight(raw) {
    if (isNonMixedNumber(raw)) return raw;
    if (raw && typeof raw === "object") {
      const obj = raw;
      if (obj.unit === "AUTO") return { unit: "AUTO" };
      if ((obj.unit === "PIXELS" || obj.unit === "PERCENT") && typeof obj.value === "number") {
        return { unit: obj.unit, value: obj.value };
      }
    }
    return void 0;
  }
  function serializeLetterSpacing(raw) {
    if (isNonMixedNumber(raw)) return raw;
    if (raw && typeof raw === "object") {
      const obj = raw;
      if ((obj.unit === "PIXELS" || obj.unit === "PERCENT") && typeof obj.value === "number") {
        return { unit: obj.unit, value: obj.value };
      }
    }
    return void 0;
  }
  function readPluginMeta(node, key) {
    if (typeof node.getPluginData !== "function") return void 0;
    try {
      const v = node.getPluginData(`layoutmail:${key}`);
      return v && v.trim() ? v.trim() : void 0;
    } catch (e) {
      return void 0;
    }
  }
  function serializeTextSegments(node) {
    if (typeof node.getStyledTextSegments !== "function") return void 0;
    try {
      const rawSegments = node.getStyledTextSegments([
        "fontName",
        "fontSize",
        "fontWeight",
        "textDecoration",
        "fills",
        "hyperlink"
      ]);
      if (!Array.isArray(rawSegments) || rawSegments.length <= 1) return void 0;
      return rawSegments.map((seg) => {
        var _a, _b;
        const fontNameObj = seg.fontName && typeof seg.fontName === "object" ? seg.fontName : void 0;
        return {
          characters: String((_a = seg.characters) != null ? _a : ""),
          start: typeof seg.start === "number" ? seg.start : void 0,
          end: typeof seg.end === "number" ? seg.end : void 0,
          fontName: fontNameObj && typeof fontNameObj.family === "string" ? { family: fontNameObj.family, style: typeof fontNameObj.style === "string" ? fontNameObj.style : void 0 } : void 0,
          fontSize: isNonMixedNumber(seg.fontSize) ? seg.fontSize : void 0,
          fontWeight: isNonMixedNumber(seg.fontWeight) ? seg.fontWeight : void 0,
          textDecoration: seg.textDecoration === "UNDERLINE" || seg.textDecoration === "STRIKETHROUGH" || seg.textDecoration === "NONE" ? seg.textDecoration : void 0,
          fills: serializePaints(seg.fills),
          hyperlink: (_b = serializeHyperlink(seg.hyperlink)) != null ? _b : null
        };
      });
    } catch (e) {
      return void 0;
    }
  }
  function serializeFigmaNode(node, options = {}) {
    var _a, _b;
    const maxDepth = (_a = options.maxDepth) != null ? _a : 14;
    const maxNodes = (_b = options.maxNodes) != null ? _b : 600;
    let visited = 0;
    const walk = (curr, depth) => {
      var _a2, _b2, _c;
      if (!curr || curr.visible === false || depth > maxDepth || visited >= maxNodes) {
        return null;
      }
      visited += 1;
      const altText = readPluginMeta(curr, "altText");
      const imageSrc = readPluginMeta(curr, "imageSrc");
      const preheader = readPluginMeta(curr, "preheader");
      const roleMeta = readPluginMeta(curr, "role");
      const categoryMeta = readPluginMeta(curr, "emailCategory");
      const darkMeta = readPluginMeta(curr, "darkModeSupport");
      const roleValue = roleMeta === "button" || roleMeta === "divider" || roleMeta === "spacer" || roleMeta === "footer" || roleMeta === "header" || roleMeta === "card" || roleMeta === "badge" ? roleMeta : void 0;
      const emailCategoryValue = categoryMeta === "marketing" || categoryMeta === "transactional" ? categoryMeta : void 0;
      const base = {
        id: curr.id,
        name: curr.name,
        visible: true,
        opacity: typeof curr.opacity === "number" ? curr.opacity : 1,
        width: isNonMixedNumber(curr.width) ? Math.round(curr.width) : void 0,
        height: isNonMixedNumber(curr.height) ? Math.round(curr.height) : void 0,
        fills: serializePaints(curr.fills),
        strokes: serializePaints(curr.strokes),
        strokeWeight: isNonMixedNumber(curr.strokeWeight) ? curr.strokeWeight : void 0,
        cornerRadius: isNonMixedNumber(curr.cornerRadius) ? curr.cornerRadius : void 0,
        topLeftRadius: isNonMixedNumber(curr.topLeftRadius) ? curr.topLeftRadius : void 0,
        topRightRadius: isNonMixedNumber(curr.topRightRadius) ? curr.topRightRadius : void 0,
        bottomRightRadius: isNonMixedNumber(curr.bottomRightRadius) ? curr.bottomRightRadius : void 0,
        bottomLeftRadius: isNonMixedNumber(curr.bottomLeftRadius) ? curr.bottomLeftRadius : void 0,
        layoutSizingHorizontal: curr.layoutSizingHorizontal,
        layoutSizingVertical: curr.layoutSizingVertical,
        layoutGrow: isNonMixedNumber(curr.layoutGrow) ? curr.layoutGrow : void 0,
        hyperlink: (_a2 = serializeHyperlink(curr.hyperlink)) != null ? _a2 : null,
        altText,
        imageSrc,
        preheader,
        role: roleValue,
        emailCategory: emailCategoryValue,
        darkModeSupport: darkMeta === "false" ? false : darkMeta === "true" ? true : void 0
      };
      if (curr.type === "TEXT") {
        const fnObj = curr.fontName && typeof curr.fontName === "object" ? curr.fontName : void 0;
        const textNode = __spreadProps(__spreadValues({}, base), {
          type: "TEXT",
          characters: String((_b2 = curr.characters) != null ? _b2 : ""),
          fontName: fnObj && typeof fnObj.family === "string" ? { family: fnObj.family, style: typeof fnObj.style === "string" ? fnObj.style : void 0 } : void 0,
          fontSize: isNonMixedNumber(curr.fontSize) ? curr.fontSize : void 0,
          fontWeight: isNonMixedNumber(curr.fontWeight) ? curr.fontWeight : void 0,
          lineHeight: serializeLineHeight(curr.lineHeight),
          letterSpacing: serializeLetterSpacing(curr.letterSpacing),
          textAlignHorizontal: curr.textAlignHorizontal,
          textDecoration: curr.textDecoration === "UNDERLINE" || curr.textDecoration === "STRIKETHROUGH" || curr.textDecoration === "NONE" ? curr.textDecoration : void 0,
          textCase: curr.textCase === "UPPER" || curr.textCase === "LOWER" || curr.textCase === "TITLE" || curr.textCase === "ORIGINAL" ? curr.textCase : void 0,
          styledTextSegments: serializeTextSegments(curr)
        });
        return textNode;
      }
      if (curr.type === "FRAME" || curr.type === "COMPONENT" || curr.type === "INSTANCE" || curr.type === "GROUP" || curr.type === "SECTION") {
        const children = Array.isArray(curr.children) ? curr.children.map((child) => walk(child, depth + 1)).filter((x) => x !== null) : [];
        const frameNode = __spreadProps(__spreadValues({}, base), {
          type: curr.type,
          layoutMode: (_c = curr.layoutMode) != null ? _c : "NONE",
          layoutWrap: curr.layoutWrap,
          itemSpacing: isNonMixedNumber(curr.itemSpacing) ? curr.itemSpacing : 0,
          counterAxisSpacing: isNonMixedNumber(curr.counterAxisSpacing) ? curr.counterAxisSpacing : void 0,
          paddingTop: isNonMixedNumber(curr.paddingTop) ? curr.paddingTop : 0,
          paddingRight: isNonMixedNumber(curr.paddingRight) ? curr.paddingRight : 0,
          paddingBottom: isNonMixedNumber(curr.paddingBottom) ? curr.paddingBottom : 0,
          paddingLeft: isNonMixedNumber(curr.paddingLeft) ? curr.paddingLeft : 0,
          primaryAxisAlignItems: curr.primaryAxisAlignItems,
          counterAxisAlignItems: curr.counterAxisAlignItems,
          clipsContent: curr.clipsContent,
          children
        });
        return frameNode;
      }
      if (curr.type === "RECTANGLE" || curr.type === "ELLIPSE" || curr.type === "VECTOR" || curr.type === "LINE") {
        const rectNode = __spreadProps(__spreadValues({}, base), {
          type: curr.type
        });
        return rectNode;
      }
      return null;
    };
    return walk(node, 0);
  }

  // plugin/code.ts
  function sendCurrentSelection() {
    const selection = figma.currentPage.selection;
    const serialized = [];
    for (const node of selection) {
      const ast = serializeFigmaNode(node);
      if (ast) {
        serialized.push(ast);
      }
    }
    figma.ui.postMessage({
      type: "selection-ast",
      pageName: figma.currentPage.name,
      selectionCount: selection.length,
      nodes: serialized
    });
  }
  figma.showUI(__html__, {
    width: 1020,
    height: 700,
    themeColors: true,
    title: "LayoutMail \u2014 Native Auto-Layout Email Compiler"
  });
  sendCurrentSelection();
  figma.on("selectionchange", () => {
    sendCurrentSelection();
  });
  figma.ui.onmessage = async (msg) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "refresh-selection") {
      sendCurrentSelection();
      return;
    }
    if (msg.type === "notify" && typeof msg.message === "string") {
      figma.notify(msg.message.slice(0, 140));
      return;
    }
    if (msg.type === "resize-ui" && typeof msg.width === "number" && typeof msg.height === "number") {
      figma.ui.resize(
        Math.max(640, Math.min(1400, Math.round(msg.width))),
        Math.max(480, Math.min(960, Math.round(msg.height)))
      );
      return;
    }
    if (msg.type === "save-meta" && msg.nodeId && msg.key && typeof msg.value === "string") {
      const target = await figma.getNodeByIdAsync(msg.nodeId);
      if (target && "setPluginData" in target) {
        target.setPluginData(`layoutmail:${msg.key}`, msg.value.slice(0, 500));
        sendCurrentSelection();
      }
    }
  };
})();
