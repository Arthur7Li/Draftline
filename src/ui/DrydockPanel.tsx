import { useEffect, useRef, useState } from 'react';
import { getAvailableFactions, getCoopArsenalFactions, getFactionBlueprints, getFactionPack, getFactionPaletteBlocks, PALETTE_GROUPS } from '../data/blocks';
import { BUILTIN_BLUEPRINTS } from '../data/blueprints';
import { formatDrydockBlockTag } from '../data/weaponGroups';
import type { EditorController } from '../input/editorController';
import type { GameWorldHandle } from '../net/worldHandle';
import type { ShipBlueprint } from '../schemas/blueprint';
import type { AdmiraltyUpgradeId } from '../schemas/campaign';
import type { BlueprintEditor } from '../sim/blueprintEditor';
import { blueprintSnapshotsEqual, blueprintStructureEqual } from '../sim/blueprintStamp';
import type { FactionId } from '../sim/shipTypes';
import { DrydockAdmiraltyDrawer } from './DrydockAdmiraltyDrawer';
import { DrydockBlockInspector } from './DrydockBlockInspector';
import { DrydockJsonModal } from './DrydockJsonModal';
import { DrydockTelemetryCard } from './DrydockTelemetryCard';
import { deleteFromHangar, isBlueprintCompatible, loadSavedHangar, saveBlueprintToHangar, saveWorkingDraft } from './hangarStorage';
import { CicButton } from './theme/CicButton';
import { CicPanel } from './theme/CicPanel';
import { CicTabs, type CicTabItem } from './theme/CicTabs';

interface DrydockPanelProps {
  readonly editor: BlueprintEditor;
  readonly controller: EditorController;
  readonly world: GameWorldHandle;
  readonly onLaunchFlagship: (bp: ShipBlueprint) => void;
  readonly onSpawnShip: (bp: ShipBlueprint, faction: FactionId) => void;
  readonly onCancelDrydock: () => void;
  readonly onResetView: () => void;
  readonly onOpenSettings: () => void;
}

export function DrydockPanel({
  editor, controller, world, onLaunchFlagship, onSpawnShip, onCancelDrydock, onResetView, onOpenSettings,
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
  useEffect(() => {
    if (!world.isCoop) return undefined;
    const id = window.setInterval(() => setWorldRev((r) => r + 1), 250);
    return () => window.clearInterval(id);
  }, [world]);
  useEffect(() => () => { if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current); }, []);
  useEffect(() => { setInspectedLockedId(null); }, [editor.activeFaction, editor.activeGroup]);

  const wState = world.getState();
  const isArenaMode = wState.mode === 'arena';
  const isCoop = wState.mode === 'coop';
  const progression = wState.progression;
  const presetFactions = isCoop ? getCoopArsenalFactions() : getAvailableFactions();
  useEffect(() => {
    controller.setBlockUnlockFilter(progression !== null ? (id) => progression.unlockedBlockIds.has(id) : null);
    return () => controller.setBlockUnlockFilter(null);
  }, [controller, progression]);

  const analysis = editor.getAnalysis();
  const groupBlocks = getFactionPaletteBlocks(editor.activeFaction, editor.activeGroup);
  const launchBp = editor.buildLaunchBlueprint();
  const liveFlagshipBp = world.getFlagshipBlueprint();
  const liveShipAlive = wState.flagship !== null;
  const structureSame = liveShipAlive && liveFlagshipBp !== null && blueprintStructureEqual(liveFlagshipBp.blocks, launchBp.blocks);
  const exactSame = structureSame && liveFlagshipBp.name === launchBp.name
    && blueprintSnapshotsEqual(liveFlagshipBp.blocks, launchBp.blocks);
  const refitValidation = !structureSame ? world.validateFlagshipRefit(launchBp, !liveShipAlive) : { ok: true, reason: null };
  const dockedPortId = world.getDockedPortId();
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
    if (isCoop) { flashToast('Requested Coalition R&D Unlock'); }
    else if (world.getState().progression?.unlockedBlockIds.has(blockId)) { setInspectedLockedId(null); editor.setActiveBlock(blockId); flashToast('Block R&D Unlocked!'); }
    setWorldRev((r) => r + 1);
  };
  const handleBuyUpgrade = (upgradeId: AdmiraltyUpgradeId) => {
    world.enqueueCommand({ type: 'buy_admiralty_upgrade', upgradeId }); world.drainCommands(); setWorldRev((r) => r + 1);
  };
  const handleCommissionEscort = () => {
    const bp = editor.buildLaunchBlueprint(); const before = progression?.activeEscorts ?? 0;
    world.enqueueCommand({ type: 'commission_escort', blueprint: bp }); world.drainCommands();
    if (isCoop) { flashToast(`Requested Escort "${bp.name}"`); }
    else {
      const after = world.getState().progression?.activeEscorts ?? 0;
      flashToast(after > before ? `Commissioned Escort "${bp.name}"` : 'Cannot commission escort');
    }
    setWorldRev((r) => r + 1);
  };

  const canLaunch = (analysis.forwardThrustKN > 0 || analysis.weaponCount > 0 || analysis.connectedCount > 0) && refitValidation.ok;
  const paletteTabItems: CicTabItem<(typeof PALETTE_GROUPS)[number]['id']>[] = PALETTE_GROUPS.map((grp) => ({
    id: grp.id,
    label: grp.label,
    badge: getFactionPaletteBlocks(editor.activeFaction, grp.id).length,
  }));
  void worldRev;

  return (
    <div className="fixed inset-0 flex flex-col justify-between p-3 pointer-events-none text-xs">
      <CicPanel as="header" className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="cic-title rounded-sm bg-sky-500/20 border border-sky-400/50 px-2 py-0.5 text-sm font-bold text-cic-accent-bright">DRYDOCK</span>
          <input type="text" value={editor.shipName} onChange={(e) => editor.setShipName(e.target.value)} placeholder="Ship Name" className="w-44 rounded-sm border border-cic-line bg-cic-bg px-2 py-1 text-slate-100 focus:border-sky-400 focus:outline-none" />
          <select
            value="" onChange={(e) => { if (e.target.value !== '') handleLoadSelect(e.target.value); }}
            className="cursor-pointer rounded-sm border border-cic-line bg-cic-bg px-2 py-1 text-slate-200 focus:border-sky-400 focus:outline-none"
          >
            <option value="">Load Preset / Hangar...</option>
            {presetFactions.map((pack) => (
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
          {(progression === null || progression.playerFaction === editor.activeFaction || (isCoop && progression.unlockedBlockIds.has(getFactionPack(editor.activeFaction).coreBlockId))) && (
            <CicButton variant="secondary" size="xs" onClick={() => editor.setCoreBlock(getFactionPack(editor.activeFaction).coreBlockId)}>
              Use {getFactionPack(editor.activeFaction).meta.code} Core
            </CicButton>
          )}
          <CicButton variant="secondary" size="xs" onClick={() => { setHangar(saveBlueprintToHangar(editor.buildLaunchBlueprint())); flashToast(`Saved "${editor.shipName}" to Hangar`); }} className="border-cyan-600/70 text-cyan-200">
            Save Hangar
          </CicButton>
          {hangar.some((h) => h.id === launchBp.id) && (
            <CicButton
              variant="hostile" size="xs"
              onClick={() => {
                if (confirmDelHangar) { setHangar(deleteFromHangar(launchBp.id)); setConfirmDelHangar(false); flashToast('Removed from Hangar'); }
                else setConfirmDelHangar(true);
              }}
              className={confirmDelHangar ? 'bg-red-600 font-bold text-white' : ''}
            >{confirmDelHangar ? 'Confirm?' : 'Del'}</CicButton>
          )}
          <CicButton variant="secondary" size="xs" onClick={() => { controller.setEnabled(false); setShowJson(true); }}>JSON</CicButton>
          {progression !== null && (
            <div className="flex items-center gap-1.5 rounded-sm border border-amber-500/40 bg-amber-950/35 px-2 py-1 text-[11px]">
              <span className="font-bold text-amber-300">{progression.bankedC} C</span>
              <span className="text-slate-500">•</span>
              <span className={analysis.totalPoints > progression.pCap ? 'font-bold text-red-400' : 'text-sky-200'}>
                {analysis.totalPoints}/{progression.pCap} P
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <CicButton variant="ghost" size="xs" disabled={!editor.canUndo()} onClick={() => editor.undo()}>Undo</CicButton>
          <CicButton variant="ghost" size="xs" disabled={!editor.canRedo()} onClick={() => editor.redo()}>Redo</CicButton>
          <CicButton variant="ghost" size="xs" onClick={onResetView}>Center (0)</CicButton>
          <CicButton variant="ghost" size="xs" onClick={onOpenSettings}>Settings</CicButton>
          {progression !== null && (
            <CicButton variant="warn" size="xs" onClick={() => { controller.setEnabled(false); setShowAdmiralty(true); }} className="font-semibold">Admiralty &amp; Escorts</CicButton>
          )}
          {isArenaMode && (
            <>
              <CicButton variant="secondary" size="xs" onClick={() => triggerSpawn('player')} className="border-sky-600/70 text-sky-200">+ Spawn Ally</CicButton>
              <CicButton variant="warn" size="xs" onClick={() => triggerSpawn('enemy')}>+ Spawn Enemy</CicButton>
            </>
          )}
          <CicButton variant="secondary" size="xs" onClick={onCancelDrydock}>Resume (Esc)</CicButton>
          <CicButton variant="ok" size="xs" chamfer disabled={!canLaunch} title={refitValidation.reason ?? undefined} onClick={() => onLaunchFlagship(editor.buildLaunchBlueprint())} className="px-3 font-semibold">
            {structureSame && !exactSame ? 'Apply Bindings (B)' : exactSame ? 'Resume (B)' : 'Launch Flagship (B)'}
          </CicButton>
        </div>
      </CicPanel>

      <div className="flex min-h-0 flex-1 items-start justify-between gap-2 overflow-hidden py-2">
        <DrydockBlockInspector editor={editor} inspectedBlockId={inspectedLockedId} progression={progression} isCoop={isCoop} onUnlockBlock={handleUnlockBlock} />
        <div className="flex max-h-full flex-col items-end gap-2 overflow-y-auto">
          <DrydockTelemetryCard analysis={analysis} spawnToast={spawnToast} pCap={progression?.pCap ?? null} onPruneDisconnected={() => editor.pruneDisconnected()} />
          {!refitValidation.ok && refitValidation.reason !== null && (
            <div className="pointer-events-auto w-72 rounded-lg border border-red-500/60 bg-red-950/85 px-3 py-1.5 text-[11px] font-semibold text-red-200 shadow-lg">{refitValidation.reason}</div>
          )}
        </div>
      </div>

      <CicPanel as="footer" topAccent={false} className="pointer-events-auto flex flex-col gap-1.5 border-t-0 border-b-2 border-b-sky-400/50 px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <CicTabs
              items={paletteTabItems}
              value={editor.activeGroup}
              onChange={(grp) => editor.setActiveGroup(grp, progression?.unlockedBlockIds)}
              variant="segmented"
              size="xs"
            />
            <span className="ml-1 text-[10px] text-slate-500">[Tab] Cycle • [/] Step</span>
          </div>
          <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto">
            <CicButton variant="secondary" size="xs" onClick={() => editor.rotateActive(1)}>Rot {editor.brushRotation * 90}° (Q/E)</CicButton>
            <CicButton variant={editor.mirrorSymmetry ? 'primary' : 'ghost'} size="xs" onClick={() => editor.toggleMirrorSymmetry()}>Sym (M): {editor.mirrorSymmetry ? 'ON' : 'OFF'}</CicButton>
            <CicButton variant={editor.autoFair ? 'ok' : 'ghost'} size="xs" onClick={() => editor.toggleAutoFair()}>Auto-Fair (F): {editor.autoFair ? 'ON' : 'OFF'}</CicButton>
            <CicButton variant={editor.showVectors ? 'warn' : 'ghost'} size="xs" onClick={() => editor.toggleVectors()}>Vectors (V): {editor.showVectors ? 'ON' : 'OFF'}</CicButton>
            <CicButton variant={editor.showBlocksGrid ? 'primary' : 'ghost'} size="xs" onClick={() => editor.toggleBlocksGrid()}>Blocks (G): {editor.showBlocksGrid ? 'ON' : 'OFF'}</CicButton>
            <CicButton variant={editor.bindingMode ? 'warn' : 'ghost'} size="xs" onClick={() => editor.toggleBindingMode()}>Bind (K): {editor.bindingMode ? 'ON' : 'OFF'}</CicButton>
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
                className={`cursor-pointer flex items-center gap-2 rounded-sm border px-2.5 py-1.5 text-left transition ${
                  locked
                    ? active ? 'border-amber-400 bg-amber-950/50 text-amber-100' : 'border-cic-line/60 bg-cic-bg/70 text-slate-500 hover:text-slate-300'
                    : active ? 'border-sky-400 bg-sky-900/60 text-white shadow-inner' : 'border-cic-line bg-cic-bg/85 text-slate-300 hover:bg-cic-elevated'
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
      </CicPanel>

      {showAdmiralty && progression !== null && (
        <DrydockAdmiraltyDrawer
          progression={progression} dockedPortName={wState.dockedPortName} dockedPortType={dockedPortType}
          shipName={editor.shipName} shipPoints={analysis.totalPoints}
          refitOk={world.validateFlagshipRefit(launchBp, !liveShipAlive).ok}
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
