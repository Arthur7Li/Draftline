import { useEffect, useState } from 'react';
import { getBlockDef } from '../data/blocks';
import { BUILTIN_BLUEPRINTS } from '../data/blueprints';
import type { EditorController } from '../input/editorController';
import type { ShipBlueprint } from '../schemas/blueprint';
import { BlueprintEditor, EDITOR_PALETTE_IDS } from '../sim/blueprintEditor';
import type { FactionId } from '../sim/shipTypes';
import { DrydockJsonModal } from './DrydockJsonModal';
import { DrydockTelemetryCard } from './DrydockTelemetryCard';
import { deleteFromHangar, loadSavedHangar, saveBlueprintToHangar, saveWorkingDraft } from './hangarStorage';

interface DrydockPanelProps {
  readonly editor: BlueprintEditor;
  readonly controller: EditorController;
  readonly onLaunchFlagship: (bp: ShipBlueprint) => void;
  readonly onSpawnShip: (bp: ShipBlueprint, faction: FactionId) => void;
  readonly onCancelDrydock: () => void;
  readonly onResetView: () => void;
}

const PALETTE_SHORT_META: Readonly<Record<string, string>> = {
  'core:hull': '4t • 100 HP',
  'core:hull_wedge': '2t • 75 HP',
  'core:armor': '8t • 240 HP',
  'core:thruster': '280 kN Jet',
  'core:turret_autocannon': 'Rapid 28 dmg',
  'core:turret_cannon': '127mm 95 HE',
};

export function DrydockPanel({
  editor, controller, onLaunchFlagship, onSpawnShip, onCancelDrydock, onResetView,
}: DrydockPanelProps) {
  const [, setRev] = useState(() => editor.revision);
  const [hangar, setHangar] = useState<ShipBlueprint[]>(() => loadSavedHangar());
  const [showJson, setShowJson] = useState(false);
  const [spawnToast, setSpawnToast] = useState<string | null>(null);

  useEffect(() => editor.subscribe(() => {
    setRev(editor.revision);
    saveWorkingDraft(editor.toDraftBlueprint());
  }), [editor]);

  const analysis = editor.getAnalysis();
  const handleLoadSelect = (value: string) => {
    if (value.startsWith('builtin:')) {
      const bp = BUILTIN_BLUEPRINTS[Number(value.slice(8))];
      if (bp !== undefined) editor.loadBlueprint(bp);
    } else if (value.startsWith('hangar:')) {
      const bp = hangar[Number(value.slice(7))];
      if (bp !== undefined) editor.loadBlueprint(bp);
    }
  };
  const triggerSpawn = (faction: FactionId) => {
    const bp = editor.buildLaunchBlueprint();
    onSpawnShip(bp, faction);
    setSpawnToast(`Spawned ${faction === 'player' ? 'Ally' : 'Enemy'} "${bp.name}" in Arena`);
    window.setTimeout(() => setSpawnToast(null), 2200);
  };
  const canLaunch = analysis.forwardThrustKN > 0 || analysis.weaponCount > 0 || analysis.connectedCount > 0;

  return (
    <div className="fixed inset-0 flex flex-col justify-between p-3 pointer-events-none font-mono text-xs">
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-xl backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-sky-500/20 border border-sky-500/40 px-2 py-1 font-semibold text-sky-300">
            DRYDOCK // M4a
          </span>
          <input
            type="text"
            value={editor.shipName}
            onChange={(e) => editor.setShipName(e.target.value)}
            placeholder="Ship Name"
            className="w-40 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100 focus:border-sky-400 focus:outline-none"
          />
          <select
            value=""
            onChange={(e) => { if (e.target.value !== '') handleLoadSelect(e.target.value); }}
            className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            <option value="">Load Template / Hangar...</option>
            {BUILTIN_BLUEPRINTS.map((bp, idx) => (
              <option key={bp.id} value={`builtin:${idx}`}>Preset: {bp.name} ({bp.blocks.length})</option>
            ))}
            {hangar.map((bp, idx) => (
              <option key={bp.id} value={`hangar:${idx}`}>Hangar: {bp.name} ({bp.blocks.length})</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setHangar(saveBlueprintToHangar(editor.buildLaunchBlueprint()));
              setSpawnToast(`Saved "${editor.shipName}" to Hangar`);
              window.setTimeout(() => setSpawnToast(null), 2000);
            }}
            className="cursor-pointer rounded border border-cyan-700/70 bg-cyan-950/60 px-2.5 py-1 text-cyan-200 hover:bg-cyan-900/70"
          >
            Save Hangar
          </button>
          {hangar.some((h) => h.id === editor.buildLaunchBlueprint().id) && (
            <button
              type="button"
              onClick={() => setHangar(deleteFromHangar(editor.buildLaunchBlueprint().id))}
              className="cursor-pointer rounded border border-red-800/70 bg-red-950/50 px-2 py-1 text-red-300 hover:bg-red-900/60"
            >
              Del
            </button>
          )}
          <button
            type="button"
            onClick={() => { controller.setEnabled(false); setShowJson(true); }}
            className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700"
          >
            JSON
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={!editor.canUndo()} onClick={() => editor.undo()} className="cursor-pointer rounded border border-slate-700 bg-slate-800/90 px-2 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-40">Undo</button>
          <button type="button" disabled={!editor.canRedo()} onClick={() => editor.redo()} className="cursor-pointer rounded border border-slate-700 bg-slate-800/90 px-2 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-40">Redo</button>
          <button type="button" onClick={onResetView} className="cursor-pointer rounded border border-slate-700 bg-slate-800/90 px-2 py-1 text-slate-300 hover:bg-slate-700">Center (0)</button>
          <button type="button" onClick={() => triggerSpawn('player')} className="cursor-pointer rounded border border-sky-700/70 bg-sky-950/60 px-2.5 py-1 text-sky-200 hover:bg-sky-900/70">+ Spawn Ally</button>
          <button type="button" onClick={() => triggerSpawn('enemy')} className="cursor-pointer rounded border border-orange-700/70 bg-orange-950/60 px-2.5 py-1 text-orange-200 hover:bg-orange-900/70">+ Spawn Enemy</button>
          <button type="button" onClick={onCancelDrydock} className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700">Resume (Esc)</button>
          <button type="button" disabled={!canLaunch} onClick={() => onLaunchFlagship(editor.buildLaunchBlueprint())} className="cursor-pointer rounded bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40">Launch Flagship (B)</button>
        </div>
      </header>

      <DrydockTelemetryCard
        analysis={analysis}
        spawnToast={spawnToast}
        onPruneDisconnected={() => editor.pruneDisconnected()}
      />

      <footer className="pointer-events-auto flex flex-col gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-xl backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {EDITOR_PALETTE_IDS.map((bid, idx) => {
              const def = getBlockDef(bid);
              const active = !editor.stampActive && editor.activeBlockId === bid;
              return (
                <button
                  key={bid}
                  type="button"
                  onClick={() => editor.setActiveBlock(bid)}
                  className={`cursor-pointer rounded border px-2.5 py-1.5 text-left transition ${
                    active ? 'border-sky-400 bg-sky-900/60 text-white shadow-inner' : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <div className="font-semibold"><span className="text-sky-400">[{idx + 1}]</span> {def.name}</div>
                  <div className="text-[10px] text-slate-400">{PALETTE_SHORT_META[bid] ?? ''}</div>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => editor.rotateActive(1)} className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-slate-200 hover:bg-slate-700">Rot {editor.brushRotation * 90}° (Q/E)</button>
            <button type="button" onClick={() => editor.toggleMirrorSymmetry()} className={`cursor-pointer rounded border px-2.5 py-1.5 font-medium ${editor.mirrorSymmetry ? 'border-sky-500/70 bg-sky-950/70 text-sky-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Sym (M): {editor.mirrorSymmetry ? 'ON' : 'OFF'}</button>
            <button type="button" onClick={() => editor.toggleAutoFair()} className={`cursor-pointer rounded border px-2.5 py-1.5 font-medium ${editor.autoFair ? 'border-emerald-500/70 bg-emerald-950/70 text-emerald-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Auto-Fair (F): {editor.autoFair ? 'ON' : 'OFF'}</button>
            <button type="button" onClick={() => editor.toggleVectors()} className={`cursor-pointer rounded border px-2.5 py-1.5 font-medium ${editor.showVectors ? 'border-amber-500/70 bg-amber-950/70 text-amber-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Vectors (V): {editor.showVectors ? 'ON' : 'OFF'}</button>
          </div>
        </div>
        <div className="text-[10px] text-slate-400">
          LMB: Paint • RMB Block/Empty: Erase/Pan • Shift+Drag: Rect Fill/Erase • Alt/MMB: Eyedropper • Ctrl+Drag/DblClick + C/X/V + M/Q/E: Stamp • Ctrl+Z/Y: Undo/Redo
        </div>
      </footer>

      {showJson && (
        <DrydockJsonModal
          blueprint={editor.toDraftBlueprint()}
          onImport={(bp) => editor.loadBlueprint(bp)}
          onClose={() => { setShowJson(false); controller.setEnabled(true); }}
        />
      )}
    </div>
  );
}
