import React, { useState, useMemo, useEffect } from 'react';
import {
  FolderPlus,
  Upload,
  Search,
  Lock,
  Unlock,
  FileText,
  Image as ImageIcon,
  Film,
  Music,
  Archive,
  File,
  Trash2,
  RotateCcw,
  Share2,
  Download,
  Printer,
  Copy,
  Edit3,
  Check,
  Layers,
  X,
  FolderOpen,
  ShieldCheck,
  Plus,
  ArrowLeft,
} from 'lucide-react';
import JSZip from 'jszip';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, googleProvider, reauthenticateWithPopup, auth } from '../../lib/firebase';
import { fetchNexusApi } from '../../lib/apiClient';
import { useNexus } from '../../context/NexusContext';
import {
  deriveGroupNameFromFiles,
  generateSafeDocId,
  inferFileKind,
  resolveGroupCoverThumbnail,
  resolveUniqueFileName,
  sortGroupsAlphabetically,
} from '../../utils/nexusLogic';
import {
  createBoundedCloudImageDataUrl,
  createImageThumbnailDataUrl,
  loadAllVaultMediaLocally,
  saveVaultMediaLocally,
  type StoredVaultMedia,
} from '../../utils/vaultMediaStore';
import type { DocumentGroupRecord, VaultDocumentRecord, VaultFileKind } from '../../types/nexus';

const DEFAULT_CATEGORIES = ['All', 'Identity', 'Certificates', 'Financial', 'Contracts', 'Personal', 'Media'];

interface QueuedUploadPreview {
  file: File;
  kind: VaultFileKind;
  previewUrl: string;
}

export function DocumentVaultModule() {
  const { user, folders, documentGroups, documents, refreshWorkspaceData, logActivity } = useNexus();

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  const [sensitiveUnlocked, setSensitiveUnlocked] = useState(false);
  const [reauthError, setReauthError] = useState('');

  // Active Document Group view
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<VaultDocumentRecord | null>(null);

  // Persisted IndexedDB thumbnails & full local media blobs (works on Spark plan without Cloudinary)
  const [localMediaMap, setLocalMediaMap] = useState<Record<string, StoredVaultMedia>>({});
  const [sessionBlobUrls, setSessionBlobUrls] = useState<Record<string, string>>({});

  // Multi-select for Bulk ZIP Download & Merge
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);

  // Minimal One-Tap "Add Photo / Document" Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState<QueuedUploadPreview[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupCategory, setNewGroupCategory] = useState('Personal');
  const [newGroupTags, setNewGroupTags] = useState('');
  const [newGroupSensitive, setNewGroupSensitive] = useState(false);

  // Collapsible Folder Modal
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParent, setNewFolderParent] = useState('');

  const [statusMsg, setStatusMsg] = useState('');
  const [uploading, setUploading] = useState(false);

  // Rename state
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Load persisted local photo thumbnails & blobs from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadAllVaultMediaLocally().then((stored) => {
      if (!active) return;
      setLocalMediaMap(stored);
      const urls: Record<string, string> = {};
      for (const [docId, item] of Object.entries(stored)) {
        if (item.blob) {
          urls[docId] = URL.createObjectURL(item.blob);
        }
      }
      setSessionBlobUrls(urls);
    });
    return () => {
      active = false;
    };
  }, []);

  // Close modals cleanly on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewDoc(null);
        setAddModalOpen(false);
        setFolderModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const localThumbByDocId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [docId, item] of Object.entries(localMediaMap)) {
      if (item.thumbnailDataUrl) {
        map[docId] = item.thumbnailDataUrl;
      } else if (sessionBlobUrls[docId]) {
        map[docId] = sessionBlobUrls[docId];
      }
    }
    return map;
  }, [localMediaMap, sessionBlobUrls]);

  const visibleGroups = useMemo(() => {
    const filtered = documentGroups.filter((g) => {
      if (showTrash ? !g.isDeleted : g.isDeleted) return false;
      if (selectedCategory !== 'All' && g.category !== selectedCategory) return false;
      if (selectedFolderId && g.folderId !== selectedFolderId) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inName = g.name.toLowerCase().includes(q);
        const inTags = (g.tags || []).some((t) => t.toLowerCase().includes(q));
        const groupFiles = documents.filter((d) => d.groupId === g.id && !d.isDeleted);
        const inFiles = groupFiles.some((f) => f.displayName.toLowerCase().includes(q));
        return inName || inTags || inFiles;
      }
      return true;
    });
    return sortGroupsAlphabetically(filtered);
  }, [documentGroups, documents, showTrash, selectedCategory, selectedFolderId, searchQuery]);

  const activeGroup = useMemo(
    () => documentGroups.find((g) => g.id === activeGroupId) || null,
    [documentGroups, activeGroupId]
  );

  const activeGroupFiles = useMemo(
    () =>
      documents
        .filter((d) => d.groupId === activeGroupId && !d.isDeleted)
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [documents, activeGroupId]
  );

  const handleReauthenticateSensitive = async () => {
    if (!auth.currentUser) return;
    setReauthError('');
    try {
      await reauthenticateWithPopup(auth.currentUser, googleProvider);
      setSensitiveUnlocked(true);
      await logActivity('vault', 'Re-authenticated to unlock sensitive document vault', 'security');
    } catch (err) {
      setReauthError(
        err instanceof Error
          ? err.message
          : 'Re-authentication could not be completed. Confirm your Google popup.'
      );
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newFolderName.trim()) return;
    const id = generateSafeDocId('fld');
    await setDoc(doc(db, 'folders', id), {
      ownerId: user.uid,
      name: newFolderName.trim().slice(0, 120),
      parentId: newFolderParent || '',
      category: selectedCategory === 'All' ? 'Personal' : selectedCategory,
      isSensitive: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setNewFolderName('');
    setNewFolderParent('');
    setFolderModalOpen(false);
    await logActivity('vault', `Created folder "${newFolderName.trim()}"`);
    await refreshWorkspaceData();
  };

  const uploadFilesIntoTargetGroup = async (
    targetGroup: {
      id: string;
      name: string;
      folderId?: string;
      isSensitive: boolean;
      tags?: string[];
      thumbnailUrl?: string;
      previewDataUrl?: string;
    },
    filesArray: File[],
    existingNamesInit: string[]
  ) => {
    if (!user || filesArray.length === 0) return;

    let cloudinaryConfig: {
      configured?: boolean;
      cloudName?: string;
      apiKey?: string;
      timestamp?: number;
      folder?: string;
      signature?: string;
    } = {};
    try {
      const signResp = await fetchNexusApi<typeof cloudinaryConfig>('/api/cloudinary/sign', {
        method: 'POST',
        requireAuth: true,
        body: { folder: `sayan-nexus/vault/${targetGroup.id}` },
      });
      cloudinaryConfig = signResp.ok && signResp.data ? signResp.data : { configured: false };
    } catch {
      cloudinaryConfig = { configured: false };
    }

    const existingNames = [...existingNamesInit];
    let addedCount = 0;
    let cloudSyncedCount = 0;
    let latestCloudThumb = targetGroup.thumbnailUrl || '';
    let latestGroupPreviewDataUrl = targetGroup.previewDataUrl || '';

    for (const file of filesArray) {
      const uniqueDisplayName = resolveUniqueFileName(file.name, existingNames);
      existingNames.push(uniqueDisplayName);
      const docId = generateSafeDocId('doc');
      const kind = inferFileKind(file.type, file.name);
      let fileUrl = '';
      let previewDataUrl = '';
      let storageProvider: 'cloudinary' | 'firestore_sync' | 'local_preview' = 'local_preview';

      let thumbDataUrl = '';
      if (kind === 'image') {
        thumbDataUrl = await createImageThumbnailDataUrl(file, 640, 0.8);
        // Always build a bounded cross-device cloud photo so photos open on EVERY phone immediately
        previewDataUrl = await createBoundedCloudImageDataUrl(file, 1280, 350000);
        const compactCover = await createBoundedCloudImageDataUrl(file, 520, 100000);
        if (compactCover) {
          latestGroupPreviewDataUrl = compactCover;
        }
      }

      if (cloudinaryConfig.configured && cloudinaryConfig.cloudName && cloudinaryConfig.signature) {
        try {
          const form = new FormData();
          form.append('file', file);
          form.append('api_key', cloudinaryConfig.apiKey || '');
          form.append('timestamp', String(cloudinaryConfig.timestamp));
          form.append('signature', cloudinaryConfig.signature);
          form.append('folder', cloudinaryConfig.folder || 'sayan-nexus/vault');

          const uploadRes = await fetch(
            `https://api.cloudinary.com/v1_1/${cloudinaryConfig.cloudName}/auto/upload`,
            { method: 'POST', body: form }
          );
          if (uploadRes.ok) {
            const uploaded = await uploadRes.json();
            fileUrl = uploaded.secure_url || '';
            if (fileUrl) {
              storageProvider = 'cloudinary';
              if (kind === 'image' && fileUrl.length <= 600) {
                latestCloudThumb = fileUrl;
              }
            }
          }
        } catch {
          // Fall back cleanly to Firestore cross-device photo sync
        }
      }

      if (storageProvider !== 'cloudinary' && previewDataUrl) {
        storageProvider = 'firestore_sync';
      }
      if (storageProvider === 'cloudinary' || storageProvider === 'firestore_sync') {
        cloudSyncedCount += 1;
      }

      const localObjUrl = URL.createObjectURL(file);
      const storedRecord: StoredVaultMedia = {
        docId,
        groupId: targetGroup.id,
        thumbnailDataUrl: thumbDataUrl || previewDataUrl,
        blob: file,
        mimeType: file.type || 'application/octet-stream',
        fileName: uniqueDisplayName,
        updatedAt: Date.now(),
      };
      await saveVaultMediaLocally(storedRecord);
      setLocalMediaMap((prev) => ({ ...prev, [docId]: storedRecord }));
      setSessionBlobUrls((prev) => ({ ...prev, [docId]: localObjUrl }));

      await setDoc(doc(db, 'documents', docId), {
        ownerId: user.uid,
        groupId: targetGroup.id,
        folderId: targetGroup.folderId || '',
        originalFileName: file.name.slice(0, 240),
        displayName: uniqueDisplayName.slice(0, 240),
        mimeType: (file.type || 'application/octet-stream').slice(0, 120),
        fileKind: kind,
        sizeBytes: file.size,
        storageProvider,
        fileUrl,
        previewDataUrl,
        isSensitive: targetGroup.isSensitive,
        isDeleted: false,
        tags: targetGroup.tags || [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addedCount += 1;
    }

    await updateDoc(doc(db, 'documentGroups', targetGroup.id), {
      fileCount: existingNamesInit.length + addedCount,
      thumbnailUrl: latestCloudThumb,
      previewDataUrl: latestGroupPreviewDataUrl,
      updatedAt: serverTimestamp(),
    });

    setStatusMsg(
      cloudSyncedCount > 0
        ? `Saved "${targetGroup.name}" (${addedCount} file${addedCount === 1 ? '' : 's'}) — synced to cloud across all your devices.`
        : `Saved "${targetGroup.name}" (${addedCount} file${addedCount === 1 ? '' : 's'}).`
    );
    await logActivity('vault', `Saved ${addedCount} file(s) into "${targetGroup.name}"`);
    await refreshWorkspaceData();
  };

  const handleSyncLegacyDocToCloud = async (fileDoc: VaultDocumentRecord) => {
    const localItem = localMediaMap[fileDoc.id];
    if (!localItem?.blob) return;
    setUploading(true);
    try {
      const cloudPreview = await createBoundedCloudImageDataUrl(localItem.blob, 1280, 350000);
      const compactCover = await createBoundedCloudImageDataUrl(localItem.blob, 520, 100000);
      if (!cloudPreview) {
        setStatusMsg('Could not compress this file for cloud sync.');
        return;
      }
      await updateDoc(doc(db, 'documents', fileDoc.id), {
        previewDataUrl: cloudPreview,
        storageProvider: fileDoc.fileUrl ? 'cloudinary' : 'firestore_sync',
        updatedAt: serverTimestamp(),
      });
      if (compactCover && fileDoc.groupId) {
        await updateDoc(doc(db, 'documentGroups', fileDoc.groupId), {
          previewDataUrl: compactCover,
          updatedAt: serverTimestamp(),
        });
      }
      setStatusMsg(`"${fileDoc.displayName}" is now synced to the cloud and visible on all devices.`);
      await refreshWorkspaceData();
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? `Cloud sync failed: ${err.message}` : 'Cloud sync failed. Please try again.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSelectModalFiles = async (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const files = Array.from(filesList);
    const previews: QueuedUploadPreview[] = await Promise.all(
      files.map(async (file) => {
        const kind = inferFileKind(file.type, file.name);
        const previewUrl = kind === 'image' ? await createImageThumbnailDataUrl(file, 480, 0.78) : '';
        return { file, kind, previewUrl };
      })
    );
    setQueuedFiles((prev) => [...prev, ...previews]);
    if (!newGroupName.trim()) {
      setNewGroupName(deriveGroupNameFromFiles(files.map((f) => f.name)));
    }
  };

  const handleSaveNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const finalName =
      newGroupName.trim() ||
      (queuedFiles.length > 0 ? deriveGroupNameFromFiles(queuedFiles.map((q) => q.file.name)) : '');
    if (!finalName) return;

    setUploading(true);
    setStatusMsg('');
    try {
      const id = generateSafeDocId('grp');
      const tags = newGroupTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15);

      await setDoc(doc(db, 'documentGroups', id), {
        ownerId: user.uid,
        name: finalName.slice(0, 160),
        folderId: selectedFolderId || '',
        category: newGroupCategory,
        tags,
        isSensitive: newGroupSensitive,
        isDeleted: false,
        fileCount: 0,
        thumbnailUrl: '',
        shareToken: '',
        shareRevoked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (queuedFiles.length > 0) {
        await uploadFilesIntoTargetGroup(
          {
            id,
            name: finalName,
            folderId: selectedFolderId || '',
            isSensitive: newGroupSensitive,
            tags,
            thumbnailUrl: '',
          },
          queuedFiles.map((q) => q.file),
          []
        );
      } else {
        setStatusMsg(`Created "${finalName}". Open it anytime to add photos or files.`);
        await logActivity('vault', `Created Document Group "${finalName}"`);
        await refreshWorkspaceData();
      }

      setNewGroupName('');
      setNewGroupTags('');
      setNewGroupSensitive(false);
      setQueuedFiles([]);
      setAddModalOpen(false);
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? `Could not save to Vault: ${err.message}` : 'Could not save to Vault. Please try again.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleUploadMoreIntoActiveGroup = async (filesList: FileList | null) => {
    if (!activeGroup || !filesList || filesList.length === 0) return;
    setUploading(true);
    try {
      await uploadFilesIntoTargetGroup(
        activeGroup,
        Array.from(filesList),
        activeGroupFiles.map((f) => f.displayName)
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? `Upload failed: ${err.message}` : 'Upload failed. Please try again.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRenameGroup = async (group: DocumentGroupRecord) => {
    if (!renameDraft.trim()) return;
    await updateDoc(doc(db, 'documentGroups', group.id), {
      name: renameDraft.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
    setRenamingGroupId(null);
    await refreshWorkspaceData();
  };

  const handleDuplicateGroup = async (group: DocumentGroupRecord) => {
    if (!user) return;
    const copyId = generateSafeDocId('grp');
    await setDoc(doc(db, 'documentGroups', copyId), {
      ownerId: user.uid,
      name: `${group.name} (Copy)`.slice(0, 160),
      folderId: group.folderId || '',
      category: group.category,
      tags: group.tags || [],
      isSensitive: group.isSensitive,
      isDeleted: false,
      fileCount: 0,
      thumbnailUrl: group.thumbnailUrl || '',
      shareToken: '',
      shareRevoked: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleSoftDeleteToggle = async (group: DocumentGroupRecord, deleted: boolean) => {
    await updateDoc(doc(db, 'documentGroups', group.id), {
      isDeleted: deleted,
      updatedAt: serverTimestamp(),
    });
    if (deleted && activeGroupId === group.id) setActiveGroupId(null);
    await logActivity('vault', `${deleted ? 'Moved to trash' : 'Restored'} "${group.name}"`);
    await refreshWorkspaceData();
  };

  const handleToggleSecureShare = async (group: DocumentGroupRecord) => {
    const hasActiveShare = Boolean(group.shareToken) && !group.shareRevoked;
    if (hasActiveShare) {
      await updateDoc(doc(db, 'documentGroups', group.id), {
        shareRevoked: true,
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`Revoked share link for "${group.name}".`);
    } else {
      const token = `shr_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
      await updateDoc(doc(db, 'documentGroups', group.id), {
        shareToken: token,
        shareRevoked: false,
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`Share token ready for "${group.name}": ${token}`);
    }
    await refreshWorkspaceData();
  };

  const handleMergeSelectedGroups = async () => {
    if (selectedGroupIds.length < 2) return;
    const targetId = selectedGroupIds[0];
    const sourceIds = selectedGroupIds.slice(1);
    const targetGroup = documentGroups.find((g) => g.id === targetId);
    if (!targetGroup) return;

    let movedFiles = 0;
    for (const srcId of sourceIds) {
      const srcFiles = documents.filter((d) => d.groupId === srcId && !d.isDeleted);
      for (const f of srcFiles) {
        await updateDoc(doc(db, 'documents', f.id), {
          groupId: targetId,
          updatedAt: serverTimestamp(),
        });
        movedFiles += 1;
      }
      await updateDoc(doc(db, 'documentGroups', srcId), {
        isDeleted: true,
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'documentGroups', targetId), {
      fileCount: targetGroup.fileCount + movedFiles,
      updatedAt: serverTimestamp(),
    });
    setSelectedGroupIds([]);
    setStatusMsg(`Merged ${sourceIds.length} item(s) into "${targetGroup.name}".`);
    await refreshWorkspaceData();
  };

  const handleBulkZipDownload = async () => {
    const targetIds = selectedGroupIds.length > 0 ? selectedGroupIds : activeGroupId ? [activeGroupId] : [];
    if (targetIds.length === 0) return;

    const zip = new JSZip();
    for (const gid of targetIds) {
      const grp = documentGroups.find((g) => g.id === gid);
      const grpFolder = zip.folder(grp?.name || gid);
      const grpFiles = documents.filter((d) => d.groupId === gid && !d.isDeleted);
      for (const f of grpFiles) {
        const stored = localMediaMap[f.id];
        if (stored?.blob) {
          grpFolder?.file(f.displayName, stored.blob);
        } else if (f.fileUrl) {
          try {
            const resp = await fetch(f.fileUrl);
            const blob = await resp.blob();
            grpFolder?.file(f.displayName, blob);
          } catch {
            grpFolder?.file(`${f.displayName}.info.txt`, `Original File: ${f.originalFileName}\nURL: ${f.fileUrl}`);
          }
        } else {
          grpFolder?.file(
            `${f.displayName}.metadata.json`,
            JSON.stringify({ id: f.id, originalFileName: f.originalFileName, mimeType: f.mimeType, sizeBytes: f.sizeBytes }, null, 2)
          );
        }
      }
    }

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sayan-nexus-vault-${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getFileIcon = (kind: VaultFileKind) => {
    if (kind === 'image') return ImageIcon;
    if (kind === 'video') return Film;
    if (kind === 'audio') return Music;
    if (kind === 'archive') return Archive;
    if (kind === 'pdf' || kind === 'office') return FileText;
    return File;
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const getDocPreviewSrc = (fileDoc: VaultDocumentRecord): string => {
    return (
      sessionBlobUrls[fileDoc.id] ||
      fileDoc.fileUrl ||
      fileDoc.previewDataUrl ||
      localMediaMap[fileDoc.id]?.thumbnailDataUrl ||
      ''
    );
  };

  return (
    <div className="space-y-5">
      {/* Minimal Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Vault
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
            Photos &amp; documents · A–Z
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] transition-colors whitespace-nowrap shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Add Photo / File</span>
        </button>
      </div>

      {/* Clean Search + Quick Utilities */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search photos, documents, or tags..."
            aria-label="Search Document Vault"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#111827] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#0071E3]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setFolderModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-medium text-neutral-700 dark:text-neutral-200 whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>New Folder</span>
          </button>

          <button
            type="button"
            onClick={() => (sensitiveUnlocked ? setSensitiveUnlocked(false) : handleReauthenticateSensitive())}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium border whitespace-nowrap ${
              sensitiveUnlocked
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#111827] text-neutral-700 dark:text-neutral-200'
            }`}
          >
            {sensitiveUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{sensitiveUnlocked ? 'Unlocked' : 'Sensitive Lock'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTrash((t) => !t)}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium border whitespace-nowrap ${
              showTrash
                ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
                : 'border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#111827] text-neutral-700 dark:text-neutral-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Trash</span>
          </button>
        </div>
      </div>

      {/* Horizontal Category & Folder Bar (Mobile-friendly — gallery starts immediately!) */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {DEFAULT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
                selectedCategory === cat
                  ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900'
                  : 'bg-white dark:bg-[#111827] text-neutral-600 dark:text-neutral-300 border border-black/[0.06] dark:border-white/[0.08]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {folders.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedFolderId('')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                selectedFolderId === ''
                  ? 'bg-[#0071E3]/10 text-[#0071E3] dark:text-[#0A84FF]'
                  : 'text-neutral-500 dark:text-neutral-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>All Folders</span>
            </button>
            {folders.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFolderId(f.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                  selectedFolderId === f.id
                    ? 'bg-[#0071E3]/10 text-[#0071E3] dark:text-[#0A84FF]'
                    : 'text-neutral-500 dark:text-neutral-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{f.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Multi-Select Action Bar */}
      {selectedGroupIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-[#111827] border border-[#0071E3]/40">
          <span className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
            {selectedGroupIds.length} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBulkZipDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0071E3] text-white text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download ZIP</span>
            </button>
            {selectedGroupIds.length >= 2 && (
              <button
                type="button"
                onClick={handleMergeSelectedGroups}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-medium"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Merge</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedGroupIds([])}
              className="px-2.5 py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {reauthError && (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {reauthError}
        </p>
      )}
      {statusMsg && (
        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg('')} aria-label="Dismiss notice" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MAIN GALLERY OR ACTIVE GROUP PHOTO VIEW */}
      {activeGroup ? (
        <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-[#111827] border border-black/[0.06] dark:border-white/[0.08] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setActiveGroupId(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Vault</span>
              </button>
              <h2 className="text-lg sm:text-xl font-semibold text-neutral-900 dark:text-white flex items-center gap-2 truncate">
                <span className="truncate">{activeGroup.name}</span>
                {activeGroup.isSensitive && <Lock className="w-4 h-4 text-amber-500 shrink-0" />}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {activeGroup.category} · {activeGroupFiles.length} item{activeGroupFiles.length === 1 ? '' : 's'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-medium cursor-pointer hover:bg-[#005BB5]">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Saving...' : 'Add Photos / Files'}</span>
                <input
                  type="file"
                  multiple
                  disabled={uploading}
                  onChange={(e) => handleUploadMoreIntoActiveGroup(e.target.files)}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                onClick={() => handleToggleSecureShare(activeGroup)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{activeGroup.shareToken && !activeGroup.shareRevoked ? 'Revoke' : 'Share'}</span>
              </button>
              <button
                type="button"
                onClick={handleBulkZipDownload}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ZIP</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>

          {activeGroup.isSensitive && !sensitiveUnlocked ? (
            <div className="p-8 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 text-center space-y-3">
              <ShieldCheck className="w-8 h-8 text-amber-600 mx-auto" />
              <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
                Identity Check Required
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-sm mx-auto">
                Verify your account to unlock this sensitive document group.
              </p>
              <button
                type="button"
                onClick={handleReauthenticateSensitive}
                className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-medium"
              >
                Unlock with Firebase
              </button>
            </div>
          ) : activeGroupFiles.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <ImageIcon className="w-9 h-9 text-neutral-400 mx-auto" />
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                No photos or files in this group yet. Tap &ldquo;Add Photos / Files&rdquo; above.
              </p>
            </div>
          ) : (
            /* VISUAL PHOTO-FIRST THUMBNAIL GRID INSIDE GROUP (Main photo up front, name cleanly below!) */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
              {activeGroupFiles.map((fileDoc) => {
                const Icon = getFileIcon(fileDoc.fileKind);
                const thumbSrc =
                  localThumbByDocId[fileDoc.id] ||
                  (fileDoc.fileKind === 'image' ? fileDoc.fileUrl || fileDoc.previewDataUrl || '' : '');
                const downloadSrc = getDocPreviewSrc(fileDoc);
                const canSyncLegacy =
                  fileDoc.fileKind === 'image' &&
                  !fileDoc.fileUrl &&
                  !fileDoc.previewDataUrl &&
                  Boolean(localMediaMap[fileDoc.id]?.blob);
                return (
                  <div
                    key={fileDoc.id}
                    className="group rounded-2xl bg-[#F5F5F7] dark:bg-[#0B1220] border border-[#E5E7EB] dark:border-[#1E293B] overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(fileDoc)}
                      aria-label={`Preview ${fileDoc.displayName}`}
                      className="aspect-square w-full bg-neutral-200/70 dark:bg-neutral-900 relative overflow-hidden flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]"
                    >
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={fileDoc.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center p-4 text-center">
                          <Icon className="w-8 h-8 text-[#0071E3] dark:text-[#0A84FF] mb-1.5" />
                          <span className="text-[11px] font-mono uppercase text-neutral-500 dark:text-neutral-400">
                            {fileDoc.fileKind}
                          </span>
                        </div>
                      )}
                    </button>
                    <div className="p-2.5 flex items-center justify-between gap-2 bg-white dark:bg-[#111827]">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(fileDoc)}
                        className="min-w-0 text-left flex-1"
                      >
                        <p className="text-xs font-medium text-neutral-900 dark:text-white truncate">
                          {fileDoc.displayName}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {formatBytes(fileDoc.sizeBytes)}
                          {fileDoc.storageProvider === 'cloudinary' || fileDoc.storageProvider === 'firestore_sync'
                            ? ' · Cloud'
                            : ''}
                        </p>
                      </button>
                      {canSyncLegacy && (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => handleSyncLegacyDocToCloud(fileDoc)}
                          className="px-2 py-1 rounded-lg bg-[#0071E3] text-white text-[10px] font-semibold shrink-0"
                        >
                          Sync
                        </button>
                      )}
                      {downloadSrc && (
                        <a
                          href={downloadSrc}
                          download={fileDoc.displayName}
                          aria-label={`Download ${fileDoc.displayName}`}
                          className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : visibleGroups.length === 0 ? (
        <div className="p-10 sm:p-14 rounded-2xl bg-white dark:bg-[#111827] border border-black/[0.06] dark:border-white/[0.08] text-center space-y-3">
          <ImageIcon className="w-10 h-10 text-neutral-400 mx-auto" />
          <h3 className="text-base font-semibold text-neutral-900 dark:text-white">
            {showTrash ? 'Trash is empty' : 'Your Vault is ready'}
          </h3>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
            Save any photo or document — its thumbnail appears right on the front with the name cleanly below.
          </p>
          {!showTrash && (
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Photo / Document</span>
            </button>
          )}
        </div>
      ) : (
        /* APPLE PHOTOS-STYLE GALLERY: Main Photo in Front, Name Underneath! */
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {visibleGroups.map((group) => {
            const isSelected = selectedGroupIds.includes(group.id);
            const groupDocs = documents.filter((d) => d.groupId === group.id && !d.isDeleted);
            const count = groupDocs.length || group.fileCount;
            const coverThumb = resolveGroupCoverThumbnail(group, documents, localThumbByDocId);
            const primaryDoc = groupDocs[0];
            const FallbackIcon = primaryDoc ? getFileIcon(primaryDoc.fileKind) : Layers;

            return (
              <div
                key={group.id}
                className={`rounded-2xl bg-white dark:bg-[#111827] border transition-colors overflow-hidden flex flex-col ${
                  isSelected
                    ? 'border-[#0071E3] ring-2 ring-[#0071E3]/30'
                    : 'border-black/[0.06] dark:border-white/[0.08]'
                }`}
              >
                {/* TOP / FRONT: Instant Visible Photo Thumbnail */}
                <div className="aspect-[4/3] bg-[#F0F1F5] dark:bg-[#0B1220] relative overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setActiveGroupId(group.id)}
                    aria-label={`Open ${group.name}`}
                    className="w-full h-full flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0071E3]"
                  >
                    {coverThumb ? (
                      <img
                        src={coverThumb}
                        alt={group.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-1.5 text-neutral-400">
                        <FallbackIcon className="w-8 h-8" />
                        <span className="text-[11px] font-medium">
                          {primaryDoc ? primaryDoc.fileKind.toUpperCase() : 'Empty'}
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Select checkbox */}
                  <button
                    type="button"
                    aria-label={`Select ${group.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedGroupIds((prev) =>
                        prev.includes(group.id) ? prev.filter((id) => id !== group.id) : [...prev, group.id]
                      );
                    }}
                    className={`absolute top-2 left-2 w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-[#0071E3] text-white'
                        : 'bg-black/45 text-white/95 hover:bg-black/65'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  {/* Top-right indicators */}
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    {count > 1 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-black/65 text-white text-[11px] font-medium">
                        {count}
                      </span>
                    )}
                    {group.isSensitive && (
                      <span className="p-1 rounded-md bg-black/65 text-amber-300" title="Sensitive">
                        <Lock className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>

                {/* BOTTOM: Clean Document Name Directly Underneath the Photo */}
                <div className="p-3 flex flex-col gap-2 flex-1 justify-between">
                  {renamingGroupId === group.id ? (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="min-w-0 flex-1 px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs bg-transparent"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameGroup(group)}
                        className="px-2 py-1 rounded-lg bg-[#0071E3] text-white text-xs font-medium"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveGroupId(group.id)}
                      className="text-left focus-visible:outline-none"
                    >
                      <p className="font-medium text-sm text-neutral-900 dark:text-white truncate">
                        {group.name}
                      </p>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        {group.category} · {count} {count === 1 ? 'item' : 'items'}
                      </p>
                    </button>
                  )}

                  <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-end gap-1 text-neutral-400">
                    <button
                      type="button"
                      aria-label={`Rename ${group.name}`}
                      onClick={() => {
                        setRenamingGroupId(group.id);
                        setRenameDraft(group.name);
                      }}
                      className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-200"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Duplicate ${group.name}`}
                      onClick={() => handleDuplicateGroup(group)}
                      className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-700 dark:hover:text-neutral-200"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={showTrash ? `Restore ${group.name}` : `Move ${group.name} to trash`}
                      onClick={() => handleSoftDeleteToggle(group, !showTrash)}
                      className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-red-500"
                    >
                      {showTrash ? <RotateCcw className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ONE-TAP ADD PHOTO / DOCUMENT MODAL (Solid opaque backdrop on mobile to prevent GPU static) */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#090D16] sm:bg-black/65 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-vault-title"
          onClick={() => setAddModalOpen(false)}
        >
          <form
            onSubmit={handleSaveNewItem}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-[#111827] border border-black/[0.08] dark:border-white/[0.1] rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 id="add-vault-title" className="text-base font-semibold text-neutral-900 dark:text-white">
                Add Photo or Document
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Close add modal"
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block p-5 rounded-2xl border-2 border-dashed border-neutral-300 dark:border-neutral-700 hover:border-[#0071E3] text-center cursor-pointer bg-[#F5F5F7] dark:bg-[#0B1220]">
              <Upload className="w-6 h-6 text-[#0071E3] mx-auto mb-1.5" />
              <span className="block text-sm font-medium text-neutral-900 dark:text-white">
                Tap to choose photos or files
              </span>
              <span className="block text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                JPG, PNG, WEBP, PDF, Video, Docs
              </span>
              <input
                type="file"
                multiple
                onChange={(e) => handleSelectModalFiles(e.target.files)}
                className="sr-only"
              />
            </label>

            {queuedFiles.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {queuedFiles.map((item, idx) => (
                  <div
                    key={`${item.file.name}_${idx}`}
                    className="relative rounded-xl overflow-hidden border border-black/[0.08] dark:border-white/[0.1] bg-[#F5F5F7] dark:bg-[#0B1220]"
                  >
                    <div className="aspect-square flex items-center justify-center overflow-hidden">
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <FileText className="w-6 h-6 text-[#0071E3]" />
                      )}
                    </div>
                    <p className="px-1.5 py-1 text-[10px] truncate text-neutral-700 dark:text-neutral-200 bg-white dark:bg-[#111827]">
                      {item.file.name}
                    </p>
                    <button
                      type="button"
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label htmlFor="vault-item-name" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Name
              </label>
              <input
                id="vault-item-name"
                type="text"
                required={queuedFiles.length === 0}
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. Aadhaar Card, Receipt, Passport Photo"
                className="w-full px-3.5 py-2.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-[#F5F5F7] dark:bg-[#0B1220] text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="vault-item-cat" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Category
                </label>
                <select
                  id="vault-item-cat"
                  value={newGroupCategory}
                  onChange={(e) => setNewGroupCategory(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-[#F5F5F7] dark:bg-[#0B1220] text-xs"
                >
                  {DEFAULT_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="vault-item-tags" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                  Tags (optional)
                </label>
                <input
                  id="vault-item-tags"
                  type="text"
                  value={newGroupTags}
                  onChange={(e) => setNewGroupTags(e.target.value)}
                  placeholder="id, work"
                  className="w-full px-3 py-2.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-[#F5F5F7] dark:bg-[#0B1220] text-xs"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={newGroupSensitive}
                onChange={(e) => setNewGroupSensitive(e.target.checked)}
                className="rounded"
              />
              <span>Lock as sensitive (requires Firebase re-auth)</span>
            </label>

            <button
              type="submit"
              disabled={uploading || (!newGroupName.trim() && queuedFiles.length === 0)}
              className="w-full py-3 rounded-xl bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] disabled:opacity-50"
            >
              {uploading ? 'Saving...' : 'Save to Vault'}
            </button>
          </form>
        </div>
      )}

      {/* NEW FOLDER MODAL */}
      {folderModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#090D16] sm:bg-black/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setFolderModalOpen(false)}
        >
          <form
            onSubmit={handleCreateFolder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#111827] border border-black/[0.08] dark:border-white/[0.1] rounded-2xl p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">New Folder</h2>
              <button type="button" onClick={() => setFolderModalOpen(false)} aria-label="Close folder dialog" className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-[#F5F5F7] dark:bg-[#0B1220] text-sm"
            />
            {folders.length > 0 && (
              <select
                value={newFolderParent}
                onChange={(e) => setNewFolderParent(e.target.value)}
                aria-label="Parent folder"
                className="w-full px-3.5 py-2.5 rounded-xl border border-black/[0.1] dark:border-white/[0.12] bg-[#F5F5F7] dark:bg-[#0B1220] text-xs"
              >
                <option value="">Top-level folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    Inside: {f.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-medium"
            >
              Create Folder
            </button>
          </form>
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX PREVIEW */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-[#090D16] sm:bg-black/85 flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="w-full max-w-4xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1E293B] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                  {previewDoc.displayName}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {formatBytes(previewDoc.sizeBytes)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {getDocPreviewSrc(previewDoc) && (
                  <a
                    href={getDocPreviewSrc(previewDoc)}
                    download={previewDoc.displayName}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0071E3] text-white text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  aria-label="Close document preview"
                  className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 sm:p-6 max-h-[78vh] overflow-auto flex items-center justify-center bg-[#F5F5F7] dark:bg-[#090D16]">
              {(() => {
                const src = getDocPreviewSrc(previewDoc);
                if (!src) {
                  return (
                    <div className="text-center py-10 space-y-2">
                      <FileText className="w-10 h-10 text-neutral-400 mx-auto" />
                      <p className="text-sm font-medium text-neutral-900 dark:text-white">
                        Older upload saved before cloud photo sync
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm">
                        Open this file once on the original phone and tap &ldquo;Sync&rdquo; (or re-upload it) — all new photos automatically sync across every phone and computer.
                      </p>
                    </div>
                  );
                }
                if (previewDoc.fileKind === 'image') {
                  return <img src={src} alt={previewDoc.displayName} className="max-h-[70vh] rounded-xl object-contain" />;
                }
                if (previewDoc.fileKind === 'pdf') {
                  return <iframe src={src} title={previewDoc.displayName} className="w-full h-[68vh] rounded-xl border border-black/[0.08]" />;
                }
                if (previewDoc.fileKind === 'video') {
                  return <video src={src} controls className="max-h-[68vh] rounded-xl" />;
                }
                if (previewDoc.fileKind === 'audio') {
                  return <audio src={src} controls className="w-full max-w-md" />;
                }
                return (
                  <div className="text-center py-8 space-y-3">
                    <Archive className="w-10 h-10 text-[#0071E3] mx-auto" />
                    <p className="text-sm font-medium">{previewDoc.originalFileName}</p>
                    <a
                      href={src}
                      download={previewDoc.displayName}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-medium"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download File</span>
                    </a>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
