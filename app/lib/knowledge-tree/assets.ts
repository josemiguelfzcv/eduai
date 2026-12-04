// The art the Tree of Knowledge draws with, layer by layer. Each layer says whether what it uses now is PROVISIONAL:
// stand-ins until the approved artwork arrives, made only from what Lyceo already had (its existing courtyard
// picture) or drawn by code. None is, or is cut from, an approved mockup. Replacing one is a change to this file:
// the layer keeps its place, its anchors say where the new picture meets the tree.

export type ArtLayer = 'environment' | 'trunk' | 'branches' | 'foliage' | 'medallions' | 'labels' | 'lighting' | 'particles' | 'foreground' | 'pedestal'

export type ArtAsset = {
  layer: ArtLayer
  /** 'image': a picture file. 'procedural': drawn by code (app/components/knowledge/). */
  kind: 'image' | 'procedural'
  src?: string
  provisional: boolean
  note: string
  /**
   * For a trunk picture: where, in the picture's own pixels, its base sits (on the pedestal) and where its limbs
   * leave it (the socket), so the code can grow the branches from there.
   */
  anchors?: { base: { x: number; y: number }; socket: { x: number; y: number; width: number }; size: { width: number; height: number } }
}

export const TREE_ART: Record<ArtLayer, ArtAsset> = {
  environment: {
    layer: 'environment',
    kind: 'image',
    src: '/images/lyceo/banners/03_courtyard_marble.webp',
    provisional: true,
    note: 'Lyceo’s existing courtyard banner, softened for depth. To be replaced by the approved courtyard.',
  },
  trunk: {
    layer: 'trunk',
    kind: 'procedural',
    provisional: true,
    note: 'A twisted olive trunk and roots drawn by code. A painted trunk can replace it with its anchors.',
  },
  branches: {
    layer: 'branches',
    kind: 'procedural',
    provisional: false,
    note: 'Always drawn by code: they grow with the course. Their bark can take a texture when one is approved.',
  },
  foliage: {
    layer: 'foliage',
    kind: 'procedural',
    provisional: true,
    note: 'Olive leaves drawn by code. Approved leaf clusters can replace the three shapes in TreeArt.',
  },
  medallions: {
    layer: 'medallions',
    kind: 'procedural',
    provisional: true,
    note: 'Metal and stone finishes in CSS, one per mastery state.',
  },
  labels: { layer: 'labels', kind: 'procedural', provisional: false, note: 'HTML text, for legibility and screen readers.' },
  lighting: { layer: 'lighting', kind: 'procedural', provisional: true, note: 'Warm light and haze in CSS gradients.' },
  particles: { layer: 'particles', kind: 'procedural', provisional: true, note: 'Reserved for Block C: golden particles on real changes.' },
  foreground: { layer: 'foreground', kind: 'procedural', provisional: true, note: 'Out-of-focus leaves at the scene’s lower corners.' },
  pedestal: {
    layer: 'pedestal',
    kind: 'procedural',
    provisional: true,
    note: 'A marble pedestal drawn by code; the course’s name is always live text on it.',
  },
}

export const provisionalLayers = () => Object.values(TREE_ART).filter((a) => a.provisional).map((a) => a.layer)
