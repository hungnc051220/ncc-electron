import { useSyncExternalStore } from "react";

/** Trạng thái một ảnh đang tải lên (ảnh xem trước dùng `blob:`, không bao giờ được lưu vào HTML). */
export interface ImageUpload {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: "uploading" | "error" | "done";
  error?: string;
  url?: string;
}

type Listener = () => void;

/**
 * Kho trạng thái tải ảnh của một trình soạn: node ảnh chỉ giữ `uploadId`, giao diện tiến trình đọc từ đây.
 * Tách khỏi ProseMirror để cập nhật % không tạo bước undo.
 */
export class ImageUploadStore {
  private uploads = new Map<string, ImageUpload>();
  private listeners = new Set<Listener>();
  private snapshot: ImageUpload[] = [];

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  get(id: string | null | undefined) {
    return id ? this.uploads.get(id) : undefined;
  }

  set(upload: ImageUpload) {
    this.uploads.set(upload.id, upload);
    this.emit();
  }

  patch(id: string, patch: Partial<ImageUpload>) {
    const current = this.uploads.get(id);
    if (!current) return;
    this.uploads.set(id, { ...current, ...patch });
    this.emit();
  }

  remove(id: string) {
    const current = this.uploads.get(id);
    if (current) URL.revokeObjectURL(current.previewUrl);
    this.uploads.delete(id);
    this.emit();
  }

  private retryHandler: ((id: string) => void) | null = null;

  /** Trình soạn đăng ký cách tải lại ảnh lỗi (NodeView gọi `retry`). */
  setRetryHandler(handler: ((id: string) => void) | null) {
    this.retryHandler = handler;
  }

  retry(id: string) {
    this.retryHandler?.(id);
  }

  /** Ảnh chưa tải xong hoặc lỗi: chưa được lưu bài. */
  pending() {
    return this.snapshot.filter((upload) => upload.status !== "done");
  }

  private emit() {
    this.snapshot = [...this.uploads.values()];
    this.listeners.forEach((listener) => listener());
  }
}

export const useImageUploads = (store: ImageUploadStore) =>
  useSyncExternalStore(store.subscribe, store.getSnapshot);

let sequence = 0;
export const nextUploadId = () => `up-${Date.now().toString(36)}-${(sequence++).toString(36)}`;
