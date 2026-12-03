import React, { useState } from 'react'
import {
  Plus,
  Play,
  Maximize2,
  Trash2,
  ArrowUp,
  ArrowDown,
  ListMusic,
  Edit3,
  Check,
  Music,
} from 'lucide-react'
import type { ScoreItem, SetList } from '../types'
import { getKeyInfo } from '../engine/musicTheory'

interface SetListsViewProps {
  setLists: SetList[]
  scores: ScoreItem[]
  onCreateSetList: (name: string, description: string, venue: string) => void
  onUpdateSetList: (updated: SetList) => void
  onDeleteSetList: (id: string) => void
  onPerformSetList: (setList: SetList, startIndex?: number) => void
  onOpenScore: (score: ScoreItem) => void
}

export const SetListsView: React.FC<SetListsViewProps> = ({
  setLists,
  scores,
  onCreateSetList,
  onUpdateSetList,
  onDeleteSetList,
  onPerformSetList,
  onOpenScore,
}) => {
  const [selectedId, setSelectedId] = useState<string>(setLists[0]?.id || '')
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newVenue, setNewVenue] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [editingMeta, setEditingMeta] = useState(false)
  const [addScoreId, setAddScoreId] = useState('')

  const active = setLists.find((s) => s.id === selectedId) || setLists[0] || null
  const scoreMap = new Map(scores.map((s) => [s.id, s]))

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    onCreateSetList(newName.trim(), newDesc.trim(), newVenue.trim())
    setNewName('')
    setNewDesc('')
    setNewVenue('')
    setCreating(false)
  }

  const moveEntry = (idx: number, dir: -1 | 1) => {
    if (!active) return
    const nextIdx = idx + dir
    if (nextIdx < 0 || nextIdx >= active.entries.length) return
    const copy = [...active.entries]
    const [moved] = copy.splice(idx, 1)
    copy.splice(nextIdx, 0, moved)
    onUpdateSetList({ ...active, entries: copy, updatedAt: Date.now() })
  }

  const removeEntry = (entryId: string) => {
    if (!active) return
    onUpdateSetList({
      ...active,
      entries: active.entries.filter((e) => e.id !== entryId),
      updatedAt: Date.now(),
    })
  }

  const updateEntryNote = (entryId: string, notes: string) => {
    if (!active) return
    onUpdateSetList({
      ...active,
      entries: active.entries.map((e) => (e.id === entryId ? { ...e, notes } : e)),
      updatedAt: Date.now(),
    })
  }

  const handleAddEntry = () => {
    if (!active || !addScoreId) return
    onUpdateSetList({
      ...active,
      entries: [
        ...active.entries,
        { id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, scoreId: addScoreId },
      ],
      updatedAt: Date.now(),
    })
    setAddScoreId('')
  }

  return (
    <div className="page-scroll setlists-layout">
      <div className="setlists-sidebar">
        <div className="setlists-sidebar-head">
          <h2>Set Lists</h2>
          <button className="btn btn-primary btn-xs" onClick={() => setCreating((v) => !v)}>
            <Plus size={14} /> New
          </button>
        </div>

        {creating && (
          <form className="setlist-create-form" onSubmit={handleCreate}>
            <input
              type="text"
              placeholder="Set List Name (e.g. Holiday Gig)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              autoFocus
            />
            <input
              type="text"
              placeholder="Venue / Occasion (optional)"
              value={newVenue}
              onChange={(e) => setNewVenue(e.target.value)}
            />
            <input
              type="text"
              placeholder="Notes (optional)"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
            <div className="row-gap">
              <button type="submit" className="btn btn-primary btn-xs">Create</button>
              <button type="button" className="btn btn-secondary btn-xs" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="setlists-list">
          {setLists.map((sl) => (
            <button
              key={sl.id}
              className={`setlist-item-btn ${active?.id === sl.id ? 'active' : ''}`}
              onClick={() => {
                setSelectedId(sl.id)
                setEditingMeta(false)
              }}
            >
              <ListMusic size={16} />
              <div className="setlist-item-text">
                <strong>{sl.name}</strong>
                <span>{sl.entries.length} songs{sl.venueOrOccasion ? ` · ${sl.venueOrOccasion}` : ''}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="setlists-detail">
        {!active ? (
          <div className="empty-state">
            <ListMusic size={34} />
            <h3>Create your first Set List</h3>
            <p>Organize scores into custom gig or rehearsal lists with instant Performance Mode switching.</p>
          </div>
        ) : (
          <>
            <div className="setlist-detail-header">
              <div>
                {editingMeta ? (
                  <div className="setlist-edit-inline">
                    <input
                      value={active.name}
                      onChange={(e) => onUpdateSetList({ ...active, name: e.target.value, updatedAt: Date.now() })}
                    />
                    <input
                      value={active.venueOrOccasion || ''}
                      placeholder="Venue / Occasion"
                      onChange={(e) => onUpdateSetList({ ...active, venueOrOccasion: e.target.value, updatedAt: Date.now() })}
                    />
                    <button className="btn btn-primary btn-xs" onClick={() => setEditingMeta(false)}>
                      <Check size={13} /> Done
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="row-gap">
                      <h1>{active.name}</h1>
                      <button className="icon-btn-sm" onClick={() => setEditingMeta(true)} title="Rename Set List">
                        <Edit3 size={14} />
                      </button>
                    </div>
                    <p className="muted">
                      {active.venueOrOccasion ? `${active.venueOrOccasion} · ` : ''}
                      {active.description || `${active.entries.length} arrangements`}
                    </p>
                  </>
                )}
              </div>

              <div className="row-gap">
                <button
                  className="btn btn-primary"
                  disabled={active.entries.length === 0}
                  onClick={() => onPerformSetList(active, 0)}
                >
                  <Maximize2 size={15} />
                  Perform Set List
                </button>
                <button
                  className="icon-btn danger"
                  onClick={() => onDeleteSetList(active.id)}
                  title="Delete Set List"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>

            <div className="setlist-add-bar">
              <select value={addScoreId} onChange={(e) => setAddScoreId(e.target.value)}>
                <option value="">+ Select a score from your library to add...</option>
                {scores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} — {s.composer || s.instrumentLabel}
                  </option>
                ))}
              </select>
              <button className="btn btn-secondary btn-sm" disabled={!addScoreId} onClick={handleAddEntry}>
                <Plus size={14} /> Add Song
              </button>
            </div>

            {active.entries.length === 0 ? (
              <div className="empty-state small">
                <Music size={28} />
                <p>No songs in this set list yet. Pick one above to build your set!</p>
              </div>
            ) : (
              <div className="setlist-tracks">
                {active.entries.map((entry, idx) => {
                  const score = scoreMap.get(entry.scoreId)
                  if (!score) return null
                  const keyInfo = getKeyInfo(score.keysig + score.customSettings.transposeSemitones)
                  return (
                    <div key={entry.id} className="setlist-track-row">
                      <div className="track-num">{idx + 1}</div>
                      <div className="track-main">
                        <div className="track-title-row">
                          <strong>{score.title}</strong>
                          <span className="muted">
                            {score.composer || score.instrumentLabel} · {score.format === 'pdf' ? 'PDF' : `Key: ${keyInfo.shortLabel}`}
                          </span>
                        </div>
                        <input
                          className="track-note-input"
                          type="text"
                          value={entry.notes || ''}
                          placeholder="Add cue / tempo / pedal note for this song..."
                          onChange={(e) => updateEntryNote(entry.id, e.target.value)}
                        />
                      </div>

                      <div className="track-actions">
                        <button
                          className="btn btn-secondary btn-xs"
                          onClick={() => onPerformSetList(active, idx)}
                          title="Perform starting here"
                        >
                          <Play size={12} /> Perform
                        </button>
                        <button
                          className="btn btn-secondary btn-xs"
                          onClick={() => onOpenScore(score)}
                        >
                          Open
                        </button>
                        <button
                          className="icon-btn-sm"
                          disabled={idx === 0}
                          onClick={() => moveEntry(idx, -1)}
                          title="Move up"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          className="icon-btn-sm"
                          disabled={idx === active.entries.length - 1}
                          onClick={() => moveEntry(idx, 1)}
                          title="Move down"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          className="icon-btn-sm danger"
                          onClick={() => removeEntry(entry.id)}
                          title="Remove from set list"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
