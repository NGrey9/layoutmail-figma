/// <reference types="@figma/plugin-typings" />

import { serializeFigmaNode, type FigmaLikeNode } from './serializer.js';
import type { FigmaNodeInput } from '../src/compiler/ir.js';

interface UiToSandboxMessage {
  type: 'refresh-selection' | 'notify' | 'resize-ui' | 'save-meta';
  message?: string;
  width?: number;
  height?: number;
  nodeId?: string;
  key?: string;
  value?: string;
}

function sendCurrentSelection(): void {
  const selection = figma.currentPage.selection;
  const serialized: FigmaNodeInput[] = [];

  for (const node of selection) {
    const ast = serializeFigmaNode(node as unknown as FigmaLikeNode);
    if (ast) {
      serialized.push(ast);
    }
  }

  figma.ui.postMessage({
    type: 'selection-ast',
    pageName: figma.currentPage.name,
    selectionCount: selection.length,
    nodes: serialized,
  });
}

figma.showUI(__html__, {
  width: 1020,
  height: 700,
  themeColors: true,
  title: 'LayoutMail — Native Auto-Layout Email Compiler',
});

sendCurrentSelection();

figma.on('selectionchange', () => {
  sendCurrentSelection();
});

figma.ui.onmessage = async (msg: UiToSandboxMessage) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'refresh-selection') {
    sendCurrentSelection();
    return;
  }

  if (msg.type === 'notify' && typeof msg.message === 'string') {
    figma.notify(msg.message.slice(0, 140));
    return;
  }

  if (msg.type === 'resize-ui' && typeof msg.width === 'number' && typeof msg.height === 'number') {
    figma.ui.resize(
      Math.max(640, Math.min(1400, Math.round(msg.width))),
      Math.max(480, Math.min(960, Math.round(msg.height)))
    );
    return;
  }

  if (msg.type === 'save-meta' && msg.nodeId && msg.key && typeof msg.value === 'string') {
    const target = await figma.getNodeByIdAsync(msg.nodeId);
    if (target && 'setPluginData' in target) {
      target.setPluginData(`layoutmail:${msg.key}`, msg.value.slice(0, 500));
      sendCurrentSelection();
    }
  }
};
