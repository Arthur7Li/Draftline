import { useEffect, useRef, useState } from 'react';
import { getAvailableFactions, getFactionBlueprints, getFactionPack, getFactionPaletteBlocks, PALETTE_GROUPS } from '../data/blocks';
import { BUILTIN_BLUEPRINTS } from '../data/blueprints';
import { formatDrydockBlockTag } from '../data/weaponGroups';
import type { EditorController } from '../input/editorController';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { AdmiraltyUpgradeId } from '../schemas/campaign';
import type { BlueprintEditor } from '../sim/blueprintEditor';
import { blueprintSnapshotsEqual, blueprintStructureEqual } from '../sim/blueprintStamp';
import type { FactionId } from '../sim/shipTypes';
import type { World } from '../sim/world';
import { DrydockAdmiraltyDrawer } from './DrydockAdmiraltyDrawer';
import { DrydockBlockInspector } from './DrydockBlockInspector';
import { DrydockJsonModal } from './DrydockJsonModal';
import { DrydockTelemetryCard } from './DrydockTelemetryCard';
import { deleteFromHangar, isBlueprintCompatible, loadSavedHangar, saveBlueprintToHangar, saveWorkingDraft } from './hangarStorage';

interface DrydockPanelProps {
  readonly editor: BlueprintEditor;
  readonly controller: EditorController;
  readonly world: World;
  readonly onLaunchFlagship: (bp: ShipBlueprint) => void;
  readonly onSpawnShip: (bp: ShipBlueprint, faction: FactionId) => void;
  readonly onCancelDrydock: () => void;
  readonly onResetView: () => void;
}

export function DrydockPanel({
  editor, controller, world, onLaunchFlagship, onSpawnShip, onCancelDrydock, onResetView,
}: DrydockPanelProps) {
  const [, setRev] = useState(() => editor.revision);
  const [worldRev, setWorldRev] = useState(0);
  const [hangar, setHangar] = useState<ShipBlueprint[]>(() => loadSavedHangar());
  const [showJson, setShowJson] = useState(false);
  const [showAdmiralty, setShowAdmiralty] = useState(false);
  const [inspectedLockedId, setInspectedLockedId] = useState<string | null>(null);
  const [spawnToast, setSpawnToast] = useState<string | null>(null);
  const [confirmDelHangar, setConfirmDelHangar] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const lastSavedDraftRevRef = useRef(editor.draftRevision);

  useEffect(() => editor.subscribe(() => {
    setRev(editor.revision);
    if (editor.draftRevision !== lastSavedDraftRevRef.current) {
      lastSavedDraftRevRef.current = editor.draftRevision;
      saveWorkingDraft(editor.toDraftBlueprint());
    }
  }), [editor]);
  useEffect(() => () => { if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current); }, []);
  useEffect(() => { setInspectedLockedId(null); }, [editor.activeFaction, editor.activeGroup]);

  const wState = world.getState();
  const isArenaMode = wState.mode === 'arena';
  const progression = wState.progression;
  useEffect(() => {
    controller.setBlockUnlockFilter(progression !== null ? (id) => progression.unlockedBlockIds.has(id) : null);
    return () => controller.setBlockUnlockFilter(null);
  }, [controller, progression]);

  const director = world.getCampaignDirector();
  const analysis = editor.getAnalysis();
  const groupBlocks = getFactionPaletteBlocks(editor.activeFaction, editor.activeGroup);
  const launchBp = editor.buildLaunchBlueprint();
  const liveFlagship = world.getFlagship();
  const structureSame = liveFlagship !== null && blueprintStructureEqual(liveFlagship.blueprint.blocks, launchBp.blocks);
  const exactSame = structureSame && liveFlagship.blueprint.name === launchBp.name
    && blueprintSnapshotsEqual(liveFlagship.blueprint.blocks, launchBp.blocks);
  const refitValidation = director !== null && !structureSame ? director.validateRefit(world, launchBp, liveFlagship === null) : { ok: true, reason: null };
  const dockedPortId = director?.getDockedPortId() ?? null;
  const dockedPortType = wState.dockedPortName !== null
    ? (wState.ports.find((p) => p.faction === 'player' && (dockedPortId !== null ? p.id === dockedPortId : p.name === wState.dockedPortName))?.portType ?? null)
    : null;

  const flashToast = (msg: string) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setSpawnToast(msg); toastTimerRef.current = window.setTimeout(() => { setSpawnToast(null); toastTimerRef.current = null; }, 2200);
  };
  const handleLoadSelect = (value: string) => {
    const bp = value.startsWith('builtin:') ? BUILTIN_BLUEPRINTS.find((b) => b.id === value.slice(8))
      : value.startsWith('hangar:') ? hangar[Number(value.slice(7))] : undefined;
    if (bp === undefined) return;
    if (!isBlueprintCompatible(bp)) { flashToast('Requires disabled mod blocks — enable mod first'); return; }
    setConfirmDelHangar(false); setInspectedLockedId(null); editor.loadBlueprint(bp);
  };
  const triggerSpawn = (faction: FactionId) => {
    const bp = editor.buildLaunchBlueprint(); onSpawnShip(bp, faction);
    flashToast(`Spawned ${faction === 'player' ? 'Ally' : 'Enemy'} "${bp.name}" in Arena`);
  };
  const handleUnlockBlock = (blockId: string) => {
    world.enqueueCommand({ type: 'unlock_block', blockId }); world.drainCommands();
    if (world.getCampaignDirector()?.progression.isBlockUnlocked(blockId)) { setInspectedLockedId(null); editor.setActiveBlock(blockId); flashToast('Block R&D Unlocked!'); }
    setWorldRev((r) => r + 1);
  };
  const handleBuyUpgrade = (upgradeId: AdmiraltyUpgradeId) => {
    world.enqueueCommand({ type: 'buy_admiralty_upgrade', upgradeId }); world.drainCommands(); setWorldRev((r) => r + 1);
  };
  const handleCommissionEscort = () => {
    const bp = editor.buildLaunchBlueprint(); const before = director?.getActiveEscortCount() ?? 0;
    world.enqueueCommand({ type: 'commission_escort', blueprint: bp }); world.drainCommands();
    const after = director?.getActiveEscortCount() ?? 0;
    flashToast(after > before ? `Commissioned Escort "${bp.name}"` : 'Cannot commission escort'); setWorldRev((r) => r + 1);
  };

  const canLaunch = (analysis.forwardThrustKN > 0 || analysis.weaponCount > 0 || analysis.connectedCount > 0) && refitValidation.ok;
  void worldRev;

  return (
    <div className="fixed inset-0 flex flex-col justify-between p-3 pointer-events-none font-mono text-xs">
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-xl backdrop-blur-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-sky-500/20 border border-sky-500/40 px-2 py-1 font-semibold text-sky-300">DRYDOCK</span>
          <input type="text" value={editor.shipName} onChange={(e) => editor.setShipName(e.target.value)} placeholder="Ship Name" className="w-36 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100 focus:border-sky-400 focus:outline-none" />
          <select
            value="" onChange={(e) => { if (e.target.value !== '') handleLoadSelect(e.target.value); }}
            className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            <option value="">Load Preset / Hangar...</option>
            {getAvailableFactions().map((pack) => (
              <optgroup key={pack.meta.id} label={`${pack.meta.code} — ${pack.meta.name}`}>
                {getFactionBlueprints(pack.meta.id, BUILTIN_BLUEPRINTS).map((bp) => (
                  <option key={bp.id} value={`builtin:${bp.id}`}>{bp.name} ({bp.blocks.length})</option>
                ))}
              </optgroup>
            ))}
            {hangar.length > 0 && (
              <optgroup label="Saved Hangar">
                {hangar.map((bp, idx) => <option key={bp.id} value={`hangar:${idx}`}>{bp.name} ({bp.blocks.length})</option>)}
              </optgroup>
            )}
          </select>
          {(progression === null || progression.playerFaction === editor.activeFaction) && (
            <button type="button" onClick={() => editor.setCoreBlock(getFactionPack(editor.activeFaction).coreBlockId)} className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700">
              Use {getFactionPack(editor.activeFaction).meta.code} Core
            </button>
          )}
          <button
            type="button" onClick={() => { setHangar(saveBlueprintToHangar(editor.buildLaunchBlueprint())); flashToast(`Saved "${editor.shipName}" to Hangar`); }}
            className="cursor-pointer rounded border border-cyan-700/70 bg-cyan-950/60 px-2.5 py-1 text-cyan-200 hover:bg-cyan-900/70"
          >Save Hangar</button>
          {hangar.some((h) => h.id === launchBp.id) && (
            <button
              type="button"
              onClick={() => {
                if (confirmDelHangar) { setHangar(deleteFromHangar(launchBp.id)); setConfirmDelHangar(false); flashToast('Removed from Hangar'); }
                else setConfirmDelHangar(true);
              }}
              className={`cursor-pointer rounded border px-2 py-1 ${confirmDelHangar ? 'border-red-400 bg-red-600 font-bold text-white' : 'border-red-800/70 bg-red-950/50 text-red-300 hover:bg-red-900/60'}`}
            >
              {confirmDelHangar ? 'Confirm?' : 'Del'}
            </button>
          )}
          <button type="button" onClick={() => { controller.setEnabled(false); setShowJson(true); }} className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700">JSON</button>
          {progression !== null && (
            <div className="flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-950/35 px-2 py-1 text-[11px]">
              <span className="font-bold text-amber-300">{progression.bankedC} C</span>
              <span className="text-slate-500">•</span>
              <span className={analysis.totalPoints > progression.pCap ? 'font-bold text-red-400' : 'text-sky-200'}>
                {analysis.totalPoints}/{progression.pCap} P
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={!editor.canUndo()} onClick={() => editor.undo()} className="cursor-pointer rounded border border-slate-700 bg-slate-800/90 px-2 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-40">Undo</button>
          <button type="button" disabled={!editor.canRedo()} onClick={() => editor.redo()} className="cursor-pointer rounded border border-slate-700 bg-slate-800/90 px-2 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-40">Redo</button>
          <button type="button" onClick={onResetView} className="cursor-pointer rounded border border-slate-700 bg-slate-800/90 px-2 py-1 text-slate-300 hover:bg-slate-700">Center (0)</button>
          {progression !== null && (
            <button type="button" onClick={() => { controller.setEnabled(false); setShowAdmiralty(true); }} className="cursor-pointer rounded border border-amber-500/70 bg-amber-950/60 px-2.5 py-1 font-semibold text-amber-200 hover:bg-amber-900/70">Admiralty & Escorts</button>
          )}
          {isArenaMode && (
            <>
              <button type="button" onClick={() => triggerSpawn('player')} className="cursor-pointer rounded border border-sky-700/70 bg-sky-950/60 px-2 py-1 text-sky-200 hover:bg-sky-900/70">+ Spawn Ally</button>
              <button type="button" onClick={() => triggerSpawn('enemy')} className="cursor-pointer rounded border border-orange-700/70 bg-orange-950/60 px-2 py-1 text-orange-200 hover:bg-orange-900/70">+ Spawn Enemy</button>
            </>
          )}
          <button type="button" onClick={onCancelDrydock} className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700">Resume (Esc)</button>
          <button
            type="button" disabled={!canLaunch} title={refitValidation.reason ?? undefined}
            onClick={() => onLaunchFlagship(editor.buildLaunchBlueprint())}
            className="cursor-pointer rounded bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
          >{structureSame && !exactSame ? 'Apply Bindings (B)' : exactSame ? 'Resume (B)' : 'Launch Flagship (B)'}</button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 items-start justify-between gap-2 overflow-hidden py-2">
        <DrydockBlockInspector editor={editor} inspectedBlockId={inspectedLockedId} progression={progression} onUnlockBlock={handleUnlockBlock} />
        <div className="flex max-h-full flex-col items-end gap-2 overflow-y-auto">
          <DrydockTelemetryCard analysis={analysis} spawnToast={spawnToast} pCap={progression?.pCap ?? null} onPruneDisconnected={() => editor.pruneDisconnected()} />
          {!refitValidation.ok && refitValidation.reason !== null && (
            <div className="pointer-events-auto w-72 rounded-lg border border-red-500/60 bg-red-950/85 px-3 py-1.5 text-[11px] font-semibold text-red-200 shadow-lg">{refitValidation.reason}</div>
          )}
        </div>
      </div>

      <footer className="pointer-events-auto flex flex-col gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/90 px-3 py-2 shadow-xl backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {PALETTE_GROUPS.map((grp) => {
              const count = getFactionPaletteBlocks(editor.activeFaction, grp.id).length;
              const isSelected = editor.activeGroup === grp.id;
              return (
                <button
                  key={grp.id} type="button" onClick={() => editor.setActiveGroup(grp.id)}
                  className={`cursor-pointer rounded px-2.5 py-1 font-semibold transition ${
                    isSelected ? 'bg-sky-600/85 text-white shadow' : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {grp.label} ({count})
                </button>
              );
            })}
            <span className="ml-1 text-[10px] text-slate-500">[Tab] Cycle • [/] Step</span>
          </div>
          <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto">
            <button type="button" onClick={() => editor.rotateActive(1)} className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700">Rot {editor.brushRotation * 90}° (Q/E)</button>
            <button type="button" onClick={() => editor.toggleMirrorSymmetry()} className={`cursor-pointer rounded border px-2 py-1 font-medium ${editor.mirrorSymmetry ? 'border-sky-500/70 bg-sky-950/70 text-sky-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Sym (M): {editor.mirrorSymmetry ? 'ON' : 'OFF'}</button>
            <button type="button" onClick={() => editor.toggleAutoFair()} className={`cursor-pointer rounded border px-2 py-1 font-medium ${editor.autoFair ? 'border-emerald-500/70 bg-emerald-950/70 text-emerald-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Auto-Fair (F): {editor.autoFair ? 'ON' : 'OFF'}</button>
            <button type="button" onClick={() => editor.toggleVectors()} className={`cursor-pointer rounded border px-2 py-1 font-medium ${editor.showVectors ? 'border-amber-500/70 bg-amber-950/70 text-amber-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Vectors (V): {editor.showVectors ? 'ON' : 'OFF'}</button>
            <button type="button" onClick={() => editor.toggleBlocksGrid()} className={`cursor-pointer rounded border px-2 py-1 font-medium ${editor.showBlocksGrid ? 'border-cyan-400/80 bg-cyan-950/70 text-cyan-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Blocks (G): {editor.showBlocksGrid ? 'ON' : 'OFF'}</button>
            <button type="button" onClick={() => editor.toggleBindingMode()} className={`cursor-pointer rounded border px-2 py-1 font-medium ${editor.bindingMode ? 'border-yellow-400/80 bg-yellow-950/70 text-yellow-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>Bind (K): {editor.bindingMode ? 'ON' : 'OFF'}</button>
          </div>
        </div>

        <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto">
          {groupBlocks.map((def, idx) => {
            const locked = progression !== null && !progression.unlockedBlockIds.has(def.id);
            const intelPct = progression?.reverseEngProgress.get(def.id) ?? 0;
            const effectiveC = Math.max(0, Math.ceil(def.unlockCost * (1 - intelPct / 100)));
            const active = (!editor.stampActive && editor.activeBlockId === def.id && inspectedLockedId === null) || inspectedLockedId === def.id;
            const hexStroke = `#${def.strokeColor.toString(16).padStart(6, '0')}`;
            return (
              <button
                key={def.id} type="button"
                onMouseEnter={() => editor.setHoveredPaletteBlock(def.id)}
                onMouseLeave={() => editor.setHoveredPaletteBlock(null)}
                onClick={() => {
                  if (locked) setInspectedLockedId(def.id);
                  else { setInspectedLockedId(null); editor.setActiveBlock(def.id); }
                }}
                className={`cursor-pointer flex items-center gap-2 rounded border px-2.5 py-1.5 text-left transition ${
                  locked
                    ? active ? 'border-amber-400 bg-amber-950/50 text-amber-100' : 'border-slate-800 bg-slate-950/70 text-slate-500 hover:text-slate-300'
                    : active ? 'border-sky-400 bg-sky-900/60 text-white shadow-inner' : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span
                  className="inline-block h-3.5 w-3.5 shrink-0 border"
                  style={{
                    borderColor: locked ? '#92400e' : hexStroke,
                    backgroundColor: `#${def.fillColor.toString(16).padStart(6, '0')}`,
                    opacity: locked ? 0.45 : 1,
                    clipPath: def.shape === 'wedge' ? 'polygon(0 0, 100% 100%, 0 100%)' : undefined,
                  }}
                />
                <div>
                  <div className="font-semibold"><span className={locked ? 'text-amber-400' : 'text-sky-400'}>[{idx + 1}]</span> {def.name}</div>
                  <div className="text-[10px] text-slate-400">{formatDrydockBlockTag(def, locked, effectiveC, intelPct)}</div>
                </div>
              </button>
            );
          })}
        </div>
        <div className="text-[10px] text-slate-400">
          {editor.bindingMode
            ? <span className="font-semibold text-yellow-300">BIND MODE: Click weapon to cycle • [1] LMB Guns • [2] RMB Missiles • [3] Space Torpedoes • [4] AUTO/PD</span>
            : 'LMB: Paint • RMB Block/Empty: Erase/Pan • Shift+Drag: Rect • G: Blocks Grid • K: Bind Weapons • Alt/MMB: Eyedropper • Ctrl+Drag + C/X/V: Stamp • Ctrl+Z/Y: Undo/Redo'}
        </div>
      </footer>

      {showAdmiralty && progression !== null && (
        <DrydockAdmiraltyDrawer
          progression={progression} dockedPortName={wState.dockedPortName} dockedPortType={dockedPortType}
          shipName={editor.shipName} shipPoints={analysis.totalPoints}
          refitOk={director !== null ? director.validateRefit(world, launchBp, liveFlagship === null).ok : true}
          refitReason={refitValidation.reason}
          onBuyUpgrade={handleBuyUpgrade} onCommissionEscort={handleCommissionEscort}
          onClose={() => { setShowAdmiralty(false); controller.setEnabled(true); }}
        />
      )}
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
