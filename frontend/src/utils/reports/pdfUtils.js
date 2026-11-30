let pdfMakePromise;

export function loadPdfMake() {
  pdfMakePromise ??= Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]).then(([{ default: pdfMake }, { default: fonts }]) => {
    pdfMake.addVirtualFileSystem(fonts);
    return pdfMake;
  }).catch((error) => {
    pdfMakePromise = undefined;
    throw error;
  });
  return pdfMakePromise;
}
