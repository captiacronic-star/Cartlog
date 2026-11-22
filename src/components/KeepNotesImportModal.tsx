import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  ClipboardPaste,
  Upload,
  Camera,
  Check,
  CheckSquare,
  Square,
  Plus,
  Minus,
  Loader2,
  FileText,
  Sparkles,
  StickyNote,
  Search,
  AlertCircle,
} from 'lucide-react';
import {
  ParsedKeepItem,
  ParsedKeepNote,
  parseKeepPlainText,
  parseKeepTakeoutJson,
  parseKeepTakeoutHtml,
  inferGroceryCategory,
} from '../utils/keepNotesParser';
import { fromCents, toCents } from '../utils/unitNormalizer';
import { GroceryCatalogItem } from '../data/groceryData';

export interface KeepImportPayload {
  noteTitle: string;
  items: ParsedKeepItem[];
  replaceExisting: boolean;
  saveAsNamedList: boolean;
  fetchOnlineAfterImport: boolean;
}

interface KeepNotesImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportKeepList: (payload: KeepImportPayload) => void;
  dataMode: 'online' | 'offline';
  scanKeepEndpoint: string;
}

type KeepImportTab = 'paste' | 'file' | 'screenshot';

async function compressScreenshotToDataUrl(file: File, maxDimension = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function KeepNotesImportModal({
  isOpen,
  onClose,
  onImportKeepList,
  dataMode,
  scanKeepEndpoint,
}: KeepNotesImportModalProps) {
  const [activeTab, setActiveTab] = useState<KeepImportTab>('paste');
  const [rawPasteText, setRawPasteText] = useState<string>('');
  const [uploadedNotes, setUploadedNotes] = useState<ParsedKeepNote[]>([]);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [noteSearch, setNoteSearch] = useState<string>('');
  const [screenshotNote, setScreenshotNote] = useState<ParsedKeepNote | null>(null);

  const [editableTitle, setEditableTitle] = useState<string>('Google Keep Grocery List');
  const [editableItems, setEditableItems] = useState<ParsedKeepItem[]>([]);
  const [skipCheckedInKeep, setSkipCheckedInKeep] = useState<boolean>(true);
  const [replaceExisting, setReplaceExisting] = useState<boolean>(false);
  const [saveAsNamedList, setSaveAsNamedList] = useState<boolean>(false);
  const [fetchOnlineAfterImport, setFetchOnlineAfterImport] = useState<boolean>(
    dataMode === 'online'
  );

  const [isScanningImage, setIsScanningImage] = useState<boolean>(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackInfo, setFeedbackInfo] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);

  const applyParsedNoteToPreview = (note: ParsedKeepNote, skipChecked = skipCheckedInKeep) => {
    setEditableTitle(note.title || 'Google Keep Grocery List');
    setEditableItems(
      note.items.map((item) => ({
        ...item,
        selectedForImport: skipChecked ? !item.isCheckedInKeep : true,
      }))
    );
  };

  const handlePasteTextChange = (nextText: string) => {
    setRawPasteText(nextText);
    setFeedbackError(null);
    if (!nextText.trim()) {
      setEditableItems([]);
      return;
    }
    const parsed = parseKeepPlainText(nextText);
    applyParsedNoteToPreview(parsed);
  };

  const handleClipboardPaste = async () => {
    setFeedbackError(null);
    setFeedbackInfo(null);
    try {
      if (!navigator.clipboard?.readText) {
        setFeedbackError(
          'Clipboard access is unavailable in this browser. Tap inside the text box and paste your Google Keep note manually.'
        );
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setFeedbackError(
          'Your clipboard is empty. Open Google Keep, copy your grocery note, then tap Paste from Clipboard.'
        );
        return;
      }
      handlePasteTextChange(text);
      setFeedbackInfo('Pasted from clipboard and parsed your Keep checklist.');
    } catch {
      setFeedbackError(
        'Browser blocked automatic clipboard read. Tap inside the box below and paste directly (Ctrl+V / long-press Paste).'
      );
    }
  };

  const handleKeepFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const MAX_KEEP_FILES = 50;
    const MAX_KEEP_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per file
    const MAX_ITEMS_PER_NOTE = 500;
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;

    const files = selectedFiles.slice(0, MAX_KEEP_FILES);
    let skippedOversizedCount = 0;

    setFeedbackError(null);
    setFeedbackInfo(null);

    const parsedNotes: ParsedKeepNote[] = [];

    for (const file of files) {
      if (file.size > MAX_KEEP_FILE_BYTES) {
        skippedOversizedCount += 1;
        continue;
      }
      try {
        const content = await file.text();
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.json')) {
          const notesFromJson = parseKeepTakeoutJson(content, file.name).map((note) => ({
            ...note,
            items: note.items.slice(0, MAX_ITEMS_PER_NOTE),
          }));
          parsedNotes.push(...notesFromJson);
        } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
          const htmlNote = parseKeepTakeoutHtml(content, file.name);
          if (htmlNote) {
            parsedNotes.push({
              ...htmlNote,
              items: htmlNote.items.slice(0, MAX_ITEMS_PER_NOTE),
            });
          }
        } else {
          const txtNote = parseKeepPlainText(
            content,
            file.name.replace(/\.(txt|md)$/i, '') || 'Keep Note'
          );
          if (txtNote.items.length > 0) {
            parsedNotes.push({
              ...txtNote,
              items: txtNote.items.slice(0, MAX_ITEMS_PER_NOTE),
            });
          }
        }
      } catch {
        // Ignore unparseable files in a multi-file Takeout batch
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    if (parsedNotes.length === 0) {
      setFeedbackError(
        skippedOversizedCount > 0
          ? 'Selected file(s) exceeded the 2 MB per-file safety limit. Choose smaller Google Keep .json, .html, or .txt note files.'
          : 'No checklist or note items were found in the selected file(s). Choose Google Keep Takeout .json, .html, or .txt note files.'
      );
      return;
    }

    // Sort active (non-trashed, non-archived) notes first
    const sorted = [...parsedNotes].sort((a, b) => {
      const scoreA = (a.isTrashed ? 2 : 0) + (a.isArchived ? 1 : 0);
      const scoreB = (b.isTrashed ? 2 : 0) + (b.isArchived ? 1 : 0);
      return scoreA - scoreB;
    });

    setUploadedNotes(sorted);
    const first = sorted[0];
    setSelectedNoteId(first.id);
    applyParsedNoteToPreview(first);
    setFeedbackInfo(
      `Loaded ${sorted.length} Google Keep note${sorted.length === 1 ? '' : 's'}. Review items below before importing.`
    );
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFeedbackError(null);
    setFeedbackInfo(null);
    setIsScanningImage(true);

    try {
      const dataUrl = await compressScreenshotToDataUrl(file);
      const res = await fetch(scanKeepEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof payload?.error === 'string'
            ? payload.error
            : 'Could not extract items from the Keep screenshot.'
        );
      }

      const rawItems = Array.isArray(payload?.items) ? payload.items : [];
      const extractedItems: ParsedKeepItem[] = rawItems
        .map((it: any, idx: number): ParsedKeepItem | null => {
          const name = typeof it?.name === 'string' ? it.name.trim() : '';
          if (!name) return null;
          const isChecked = Boolean(it?.isChecked);
          const priceNum =
            typeof it?.explicitPrice === 'number' && it.explicitPrice > 0
              ? toCents(it.explicitPrice)
              : undefined;
          const allowedCats: ReadonlySet<string> = new Set([
            'Produce',
            'Dairy & Eggs',
            'Meat & Seafood',
            'Pantry',
            'Bakery',
            'Frozen',
            'Beverages',
            'Household',
          ]);
          const category = (
            typeof it?.category === 'string' && allowedCats.has(it.category)
              ? it.category
              : inferGroceryCategory(name)
          ) as GroceryCatalogItem['category'];

          return {
            id: `keep-shot-${Date.now()}-${idx}`,
            rawText: name,
            name,
            qty: Math.min(99, Math.max(1, Number(it?.quantity) || 1)),
            unit: typeof it?.unit === 'string' && it.unit.trim() ? it.unit.trim() : '1 Unit',
            category,
            explicitPriceCents: priceNum,
            isCheckedInKeep: isChecked,
            selectedForImport: skipCheckedInKeep ? !isChecked : true,
          };
        })
        .filter((x: ParsedKeepItem | null): x is ParsedKeepItem => Boolean(x));

      if (extractedItems.length === 0) {
        setFeedbackError(
          'No grocery items were detected in that screenshot. Try cropping closer to your Google Keep checklist or paste the text directly.'
        );
        return;
      }

      const noteObj: ParsedKeepNote = {
        id: `keep-screenshot-${Date.now()}`,
        title:
          typeof payload?.title === 'string' && payload.title.trim()
            ? payload.title.trim()
            : 'Google Keep Screenshot List',
        sourceFormat: 'keep_screenshot',
        labels: [],
        items: extractedItems,
      };

      setScreenshotNote(noteObj);
      applyParsedNoteToPreview(noteObj);
      setFeedbackInfo(
        `Extracted ${extractedItems.length} item${
          extractedItems.length === 1 ? '' : 's'
        } from your Google Keep screenshot.`
      );
    } catch (err: any) {
      setFeedbackError(
        err?.message ||
          'Screenshot extraction failed. You can also copy & paste your Keep note in the first tab.'
      );
    } finally {
      setIsScanningImage(false);
      if (screenshotInputRef.current) {
        screenshotInputRef.current.value = '';
      }
    }
  };

  const filteredUploadedNotes = useMemo(() => {
    if (!noteSearch.trim()) return uploadedNotes;
    const q = noteSearch.toLowerCase();
    return uploadedNotes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.labels.some((l) => l.toLowerCase().includes(q)) ||
        n.items.some((i) => i.name.toLowerCase().includes(q))
    );
  }, [uploadedNotes, noteSearch]);

  const selectedCount = useMemo(
    () => editableItems.filter((i) => i.selectedForImport).length,
    [editableItems]
  );

  const checkedInKeepCount = useMemo(
    () => editableItems.filter((i) => i.isCheckedInKeep).length,
    [editableItems]
  );

  const toggleSkipChecked = (nextSkip: boolean) => {
    setSkipCheckedInKeep(nextSkip);
    setEditableItems((prev) =>
      prev.map((item) =>
        item.isCheckedInKeep ? { ...item, selectedForImport: !nextSkip } : item
      )
    );
  };

  const toggleItemSelected = (id: string) => {
    setEditableItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, selectedForImport: !item.selectedForImport } : item
      )
    );
  };

  const adjustItemQty = (id: string, delta: number) => {
    setEditableItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, qty: Math.min(99, Math.max(1, item.qty + delta)) }
          : item
      )
    );
  };

  const handleConfirmImport = () => {
    const chosen = editableItems.filter((i) => i.selectedForImport);
    if (chosen.length === 0) return;

    onImportKeepList({
      noteTitle: editableTitle.trim() || 'Google Keep List',
      items: chosen,
      replaceExisting,
      saveAsNamedList,
      fetchOnlineAfterImport: dataMode === 'online' && fetchOnlineAfterImport,
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keep-import-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Drag Handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
                <StickyNote className="w-4 h-4 text-amber-700" />
              </div>
              <h2
                id="keep-import-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 truncate"
              >
                Import List from Google Keep
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Import Keep checklists via clipboard paste, Google Takeout files (.json / .html), or a Keep screenshot.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Keep Importer"
            className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-slate-100 bg-slate-50/70">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('paste');
                setFeedbackError(null);
                if (rawPasteText.trim()) {
                  applyParsedNoteToPreview(parseKeepPlainText(rawPasteText));
                }
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'paste'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">Paste / Copy</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('file');
                setFeedbackError(null);
                const active = uploadedNotes.find((n) => n.id === selectedNoteId);
                if (active) applyParsedNoteToPreview(active);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'file'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">Keep Files</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('screenshot');
                setFeedbackError(null);
                if (screenshotNote) applyParsedNoteToPreview(screenshotNote);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 min-h-[40px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeTab === 'screenshot'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">Screenshot</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {/* Feedback Messages */}
          {feedbackError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{feedbackError}</span>
            </div>
          )}

          {feedbackInfo && !feedbackError && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{feedbackInfo}</span>
            </div>
          )}

          {/* TAB 1: PASTE / CLIPBOARD FROM GOOGLE KEEP */}
          {activeTab === 'paste' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600 leading-relaxed">
                  In <strong className="text-slate-800">Google Keep</strong>, open your list → copy items (or tap <span className="font-mono text-[11px]">⋮ → Send → Copy</span>) → paste here.
                </p>
                <button
                  type="button"
                  onClick={() => void handleClipboardPaste()}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste from Clipboard</span>
                </button>
              </div>

              <textarea
                rows={5}
                value={rawPasteText}
                onChange={(e) => handlePasteTextChange(e.target.value)}
                placeholder={
                  'Weekly Groceries:\n[ ] 2x Whole Milk 1 gal\n[ ] 12ct Large Eggs\n[ ] Boneless Chicken Breast 2 lb\n[x] Paper Towels (already checked in Keep)'
                }
                aria-label="Paste Google Keep note text"
                className="w-full p-3 text-base sm:text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          )}

          {/* TAB 2: UPLOAD GOOGLE KEEP TAKEOUT FILES (.json / .html / .txt) */}
          {activeTab === 'file' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 text-center space-y-2.5">
                <div className="text-xs font-semibold text-slate-800">
                  Upload Google Keep Export Files (.json, .html, or .txt)
                </div>
                <p className="text-[11px] text-slate-500 max-w-md mx-auto leading-relaxed">
                  Supports single or multiple notes exported from <strong className="text-slate-700">Google Takeout (Keep)</strong>. Preserves note titles, labels, and checked/unchecked boxes automatically.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".json,.html,.htm,.txt,.md,application/json,text/html,text/plain"
                  onChange={handleKeepFilesUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 min-h-[42px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Choose Keep File(s)</span>
                </button>
              </div>

              {uploadedNotes.length > 1 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Select Keep Note ({uploadedNotes.length} found)
                    </span>
                    <div className="relative w-44">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={noteSearch}
                        onChange={(e) => setNoteSearch(e.target.value)}
                        placeholder="Filter notes..."
                        className="w-full pl-8 pr-2.5 py-1.5 text-base sm:text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                    {filteredUploadedNotes.map((note) => {
                      const isSelected = note.id === selectedNoteId;
                      const uncheckedCnt = note.items.filter((i) => !i.isCheckedInKeep).length;
                      return (
                        <button
                          key={note.id}
                          type="button"
                          onClick={() => {
                            setSelectedNoteId(note.id);
                            applyParsedNoteToPreview(note);
                          }}
                          className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-amber-50 border-amber-400 text-slate-900'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                          }`}
                        >
                          <div className="text-xs font-bold truncate flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span className="truncate">{note.title}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                            <span>{uncheckedCnt} unchecked</span>
                            <span aria-hidden="true">·</span>
                            <span>{note.items.length} total</span>
                            {note.labels.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate text-emerald-700">
                                  {note.labels[0]}
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SCREENSHOT OF GOOGLE KEEP NOTE */}
          {activeTab === 'screenshot' && (
            <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 text-center space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">
                Import from a Google Keep Screenshot
              </div>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto leading-relaxed">
                Take a screenshot of your grocery checklist in the Google Keep app and upload it here. Unchecked items are extracted automatically without guessing prices.
              </p>
              <input
                ref={screenshotInputRef}
                type="file"
                accept="image/*"
                onChange={handleScreenshotUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isScanningImage}
                onClick={() => screenshotInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {isScanningImage ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Reading Keep Screenshot...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" />
                    <span>Choose Keep Screenshot</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* LIVE PARSED CHECKLIST PREVIEW */}
          {editableItems.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Keep Note Title
                  </label>
                  <input
                    type="text"
                    value={editableTitle}
                    onChange={(e) => setEditableTitle(e.target.value)}
                    className="w-full px-3 py-1.5 text-base sm:text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  />
                </div>

                {checkedInKeepCount > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1 sm:pt-4 shrink-0">
                    <input
                      type="checkbox"
                      checked={skipCheckedInKeep}
                      onChange={(e) => toggleSkipChecked(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Skip {checkedInKeepCount} checked in Keep</span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Items Ready to Import ({selectedCount} of {editableItems.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditableItems((prev) =>
                        prev.map((i) => ({ ...i, selectedForImport: true }))
                      )
                    }
                    className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditableItems((prev) =>
                        prev.map((i) => ({ ...i, selectedForImport: false }))
                      )
                    }
                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {editableItems.map((item) => (
                  <div
                    key={item.id}
                    className={`px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                      item.selectedForImport ? 'bg-white' : 'bg-slate-50/80 opacity-60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleItemSelected(item.id)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left min-h-[38px] cursor-pointer"
                    >
                      {item.selectedForImport ? (
                        <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-semibold truncate ${
                            item.isCheckedInKeep
                              ? 'line-through text-slate-500'
                              : 'text-slate-900'
                          }`}
                        >
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span>{item.category}</span>
                          {item.unit !== '1 Unit' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{item.unit}</span>
                            </>
                          )}
                          {item.explicitPriceCents && item.explicitPriceCents > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-semibold text-emerald-700">
                                ${fromCents(item.explicitPriceCents).toFixed(2)}
                              </span>
                            </>
                          )}
                          {item.isCheckedInKeep && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700">Checked in Keep</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => adjustItemQty(item.id, -1)}
                        aria-label={`Decrease quantity for ${item.name}`}
                        className="w-8 h-8 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold text-slate-900">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustItemQty(item.id, 1)}
                        aria-label={`Increase quantity for ${item.name}`}
                        className="w-8 h-8 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Import Behavior Options */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="keep-import-mode"
                      checked={!replaceExisting}
                      onChange={() => setReplaceExisting(false)}
                      className="text-emerald-700 focus:ring-emerald-600"
                    />
                    <span className="font-medium">Append to current list</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="keep-import-mode"
                      checked={replaceExisting}
                      onChange={() => setReplaceExisting(true)}
                      className="text-emerald-700 focus:ring-emerald-600"
                    />
                    <span className="font-medium">Replace current list</span>
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 pt-1 border-t border-slate-200/70">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveAsNamedList}
                      onChange={(e) => setSaveAsNamedList(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Also save as named list in Lists Manager</span>
                  </label>

                  {dataMode === 'online' && (
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fetchOnlineAfterImport}
                        onChange={(e) => setFetchOnlineAfterImport(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Fetch online prices after import</span>
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Transparent Note on Google Keep Account Support */}
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Note: Google restricts direct Keep API sign-in to Enterprise Workspace admin domains, so CartScout supports clipboard paste, Google Takeout exports (.json / .html), and Keep screenshots for every personal and Workspace Google account.
          </p>
        </div>

        {/* Pinned Footer CTA */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 bg-white flex items-center justify-between gap-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={handleConfirmImport}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 active:scale-[0.99] rounded-xl transition-all cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>
              {selectedCount > 0
                ? `Import ${selectedCount} Keep Item${selectedCount === 1 ? '' : 's'}`
                : 'Add Keep Note Above to Import'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
