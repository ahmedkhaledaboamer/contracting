/** Reads images to data URLs so uploads display without a backend. */
export function readPhotos(files: FileList | null): Promise<string[]> {
  return Promise.all(
    Array.from(files ?? []).map(
      (file) =>
        new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        })
    )
  );
}
