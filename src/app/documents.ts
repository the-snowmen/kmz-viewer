import type { BBox, KmlDocument, KmlNode } from '../model/types.ts';
import { isContainer } from '../model/types.ts';
import type { AssetResolver } from '../loaders/AssetResolver.ts';

export interface OpenDocument {
  id: string;
  fileName: string;
  title: string;
  document: KmlDocument;
  resolver: AssetResolver;
  visible: boolean;
}

export function namespaceDocument(source: KmlDocument, documentId: string): KmlDocument {
  const nodeIndex = new Map<string, KmlNode>();
  const cloneNode = (node: KmlNode): KmlNode => {
    const id = `${documentId}:${node.id}`;
    let clone: KmlNode;
    if (isContainer(node)) clone = { ...node, id, children: node.children.map(cloneNode) };
    else clone = { ...node, id };
    nodeIndex.set(id, clone);
    return clone;
  };
  return {
    roots: source.roots.map(cloneNode),
    nodeIndex,
    bounds: source.bounds ? [...source.bounds] as BBox : undefined,
    warnings: source.warnings.map((warning) => ({ ...warning })),
  };
}

export function combineDocuments(documents: OpenDocument[]): KmlDocument {
  const visible = documents.filter((entry) => entry.visible);
  const nodeIndex = new Map<string, KmlNode>();
  const roots: KmlNode[] = [];
  let bounds: BBox | undefined;
  for (const entry of visible) {
    roots.push(...entry.document.roots);
    for (const [id, node] of entry.document.nodeIndex) nodeIndex.set(id, node);
    if (entry.document.bounds) bounds = extendBounds(bounds, entry.document.bounds);
  }
  return { roots, nodeIndex, bounds, warnings: visible.flatMap((entry) => entry.document.warnings) };
}

export function documentIdForFeature(featureId: string): string | undefined {
  const separator = featureId.indexOf(':');
  return separator > 0 ? featureId.slice(0, separator) : undefined;
}

function extendBounds(current: BBox | undefined, next: BBox): BBox {
  if (!current) return [...next] as BBox;
  return [
    Math.min(current[0], next[0]),
    Math.min(current[1], next[1]),
    Math.max(current[2], next[2]),
    Math.max(current[3], next[3]),
  ];
}
