import { create } from 'zustand';
import { dbOperations } from '@/lib/db';
import { toast } from 'sonner';
import { reviveOrUpsertRecord, recordAuditEvent } from '@/utils/auditLogger';

/**
 * Delete History Store
 * Tracks deleted items for Navbar undo/redo — same revive path as Audit Log Restore.
 */
const useDeleteHistoryStore = create((set, get) => ({
  deleteHistory: [],
  currentPosition: -1,

  /**
   * Add a deleted item to history (dedupes consecutive same id).
   */
  addDeletedItem: (table, data, metadata = {}) => {
    if (!table || !data?.id) return;
    const { deleteHistory, currentPosition } = get();
    const last = currentPosition >= 0 ? deleteHistory[currentPosition] : null;
    if (
      last &&
      !last.isUndone &&
      last.table === table &&
      String(last.data?.id) === String(data.id)
    ) {
      return;
    }

    const deletedItem = {
      id: `${table}_${data.id}_${Date.now()}`,
      table,
      data,
      metadata,
      deletedAt: new Date().toISOString(),
      isUndone: false,
    };

    const newHistory = deleteHistory.slice(0, currentPosition + 1);
    newHistory.push(deletedItem);
    const trimmedHistory = newHistory.slice(-50);

    set({
      deleteHistory: trimmedHistory,
      currentPosition: trimmedHistory.length - 1,
    });
  },

  /**
   * Undo last delete — soft-delete revive via audit helper, then RESTORE audit row.
   */
  undo: async () => {
    const { deleteHistory, currentPosition } = get();

    if (currentPosition < 0 || deleteHistory.length === 0) {
      toast.info('Nothing to undo');
      return false;
    }

    const itemToRestore = deleteHistory[currentPosition];
    if (itemToRestore.isUndone) {
      toast.info('This item is already restored');
      return false;
    }

    try {
      const { result, mode } = await reviveOrUpsertRecord(
        itemToRestore.table,
        itemToRestore.data,
        { sourceAction: 'DELETE' }
      );

      const updatedHistory = [...deleteHistory];
      updatedHistory[currentPosition] = { ...itemToRestore, isUndone: true };

      set({
        deleteHistory: updatedHistory,
        currentPosition: currentPosition - 1,
      });

      await recordAuditEvent({
        actionType: 'RESTORE',
        entityType: itemToRestore.table,
        entityId: String(itemToRestore.data?.id || ''),
        description: `Undo restore ${itemToRestore.table}: ${
          itemToRestore.data?.name || itemToRestore.data?.id || ''
        }`,
        details: result || itemToRestore.data,
        metadata: {
          store: itemToRestore.table,
          operation: 'RESTORE',
          restoreMode: mode,
          source: 'navbar_undo',
        },
      });

      toast.success(`Restored ${itemToRestore.table.replace(/_/g, ' ')}`);
      return true;
    } catch (error) {
      console.error('Error during undo:', error);
      toast.error(error?.message || 'Failed to restore deleted item');
      return false;
    }
  },

  /**
   * Redo last undone delete — soft-delete again + audit DELETE.
   */
  redo: async () => {
    const { deleteHistory, currentPosition } = get();
    const nextPosition = currentPosition + 1;

    if (nextPosition >= deleteHistory.length) {
      toast.info('Nothing to redo');
      return false;
    }

    const itemToDelete = deleteHistory[nextPosition];
    if (!itemToDelete.isUndone) {
      toast.info('This item is already deleted');
      return false;
    }

    try {
      // skipUndoHistory: redo must not push a new stack entry
      await dbOperations.delete(itemToDelete.table, itemToDelete.data.id, {
        skipUndoHistory: true,
      });

      const updatedHistory = [...deleteHistory];
      updatedHistory[nextPosition] = { ...itemToDelete, isUndone: false };

      set({
        deleteHistory: updatedHistory,
        currentPosition: nextPosition,
      });

      toast.success(`Re-deleted ${itemToDelete.table.replace(/_/g, ' ')}`);
      return true;
    } catch (error) {
      console.error('Error during redo:', error);
      toast.error(error?.message || 'Failed to re-delete item');
      return false;
    }
  },

  canUndo: () => {
    const { deleteHistory, currentPosition } = get();
    return (
      currentPosition >= 0 &&
      deleteHistory.length > 0 &&
      !deleteHistory[currentPosition]?.isUndone
    );
  },

  canRedo: () => {
    const { deleteHistory, currentPosition } = get();
    const nextPosition = currentPosition + 1;
    return (
      nextPosition < deleteHistory.length && deleteHistory[nextPosition]?.isUndone
    );
  },

  getPendingDeletesCount: () => {
    const { deleteHistory, currentPosition } = get();
    return deleteHistory
      .slice(0, currentPosition + 1)
      .filter((item) => !item.isUndone).length;
  },

  clearHistory: () => {
    set({
      deleteHistory: [],
      currentPosition: -1,
    });
    toast.success('Delete history cleared');
  },
}));

export default useDeleteHistoryStore;
