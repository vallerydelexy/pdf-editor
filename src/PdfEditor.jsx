import { useState, useRef, useEffect } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  Download,
  UploadCloud,
  ChevronLeft,
  ChevronRight,
  Hash,
} from "lucide-react";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export default function PdfEditor() {
  const [pdfBytes, setPdfBytes] = useState(null);
  const [textItems, setTextItems] = useState([]);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [scale] = useState(1.5);
  const [originalPdfDoc, setOriginalPdfDoc] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [allPagesTextItems, setAllPagesTextItems] = useState({});
  const [pageThumbnails, setPageThumbnails] = useState({});
  const [pageInputValue, setPageInputValue] = useState("1");

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const pdfDocRef = useRef(null);
  const renderTaskRef = useRef(null);
  const isRenderingRef = useRef(false);
  const renderVersionRef = useRef(0);

  // Render a specific page
  const renderPage = async (pageNumber) => {
    if (!pdfDocRef.current || !canvasRef.current) return;

    // Cancel any ongoing render task
    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    }

    const page = await pdfDocRef.current.getPage(pageNumber);
    const viewport = page.getViewport({ scale });

    setDimensions({ width: viewport.width, height: viewport.height });

    const canvas = canvasRef.current;
    const context = canvas.getContext("2d");

    const dpr = window.devicePixelRatio || 1;
    canvas.width = viewport.width * dpr;
    canvas.height = viewport.height * dpr;
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    context.scale(dpr, dpr);

    renderTaskRef.current = page.render({ canvasContext: context, viewport });
    await renderTaskRef.current.promise;
    renderTaskRef.current = null;

    // Extract text for this page if not already extracted
    if (!allPagesTextItems[pageNumber]) {
      const textContent = await page.getTextContent();
      const extractedItems = textContent.items.map((item, index) => {
        const tx = item.transform;
        return {
          id: `${pageNumber}-${index}`,
          originalText: item.str,
          text: item.str,
          x: tx[4],
          y: tx[5],
          fontSize: tx[0],
          width: item.width,
          height: item.height,
          isEditing: false,
          isChanged: false,
        };
      });

      setAllPagesTextItems((prev) => ({
        ...prev,
        [pageNumber]: extractedItems,
      }));
      setTextItems(extractedItems);
    } else {
      setTextItems(allPagesTextItems[pageNumber]);
    }
  };

  // Generate thumbnail for a specific page
  const generateThumbnail = async (pageNumber) => {
    if (!pdfDocRef.current || pageThumbnails[pageNumber]) return;

    try {
      const page = await pdfDocRef.current.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 0.2 }); // Small scale for thumbnails

      // Create a temporary canvas for thumbnail
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");

      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvasContext: context, viewport }).promise;

      // Convert canvas to data URL
      const thumbnailDataUrl = canvas.toDataURL();

      setPageThumbnails((prev) => ({
        ...prev,
        [pageNumber]: thumbnailDataUrl,
      }));
    } catch (error) {
      console.error(
        `Error generating thumbnail for page ${pageNumber}:`,
        error,
      );
    }
  };

  // Generate all thumbnails
  const generateAllThumbnails = async () => {
    if (!pdfDocRef.current) return;

    const numPages = pdfDocRef.current.numPages;
    for (let i = 1; i <= numPages; i++) {
      await generateThumbnail(i);
    }
  };

  const processFile = async (file) => {
    if (!file || file.type !== "application/pdf") return;

    const arrayBuffer = await file.arrayBuffer();
    const pdfBytesCopy = arrayBuffer.slice(0);
    setPdfBytes(pdfBytesCopy);

    const pdfDoc = await PDFDocument.load(pdfBytesCopy);
    setOriginalPdfDoc(pdfDoc);

    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    pdfDocRef.current = pdf;

    const numPages = pdf.numPages;
    setTotalPages(numPages);
    setCurrentPage(1);
    setPageInputValue("1");
    setAllPagesTextItems({});
    setPageThumbnails({});

    // Render first page
    await renderPage(1);

    // Generate thumbnails for all pages
    generateAllThumbnails();
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    await processFile(file);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    await processFile(file);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleTextClick = (id) => {
    setTextItems((items) =>
      items.map((item) =>
        item.id === id ? { ...item, isEditing: true } : item,
      ),
    );
  };

  const handleTextChange = (id, newText) => {
    const updatedItems = textItems.map((item) =>
      item.id === id
        ? {
            ...item,
            text: newText,
            isChanged: newText !== item.originalText,
          }
        : item,
    );

    setTextItems(updatedItems);

    // Update the allPagesTextItems state with the updated items
    setAllPagesTextItems((prev) => ({
      ...prev,
      [currentPage]: updatedItems,
    }));
  };

  const handleBlur = (id) => {
    setTextItems((items) =>
      items.map((item) =>
        item.id === id ? { ...item, isEditing: false } : item,
      ),
    );
  };

  const goToNextPage = () => {
    if (currentPage < totalPages) {
      // Save current page's text items before navigating
      setAllPagesTextItems((prev) => ({
        ...prev,
        [currentPage]: textItems,
      }));

      const nextPage = currentPage + 1;
      setCurrentPage(nextPage);
      setPageInputValue(nextPage.toString());
      renderPage(nextPage);
    }
  };

  const goToPreviousPage = () => {
    if (currentPage > 1) {
      // Save current page's text items before navigating
      setAllPagesTextItems((prev) => ({
        ...prev,
        [currentPage]: textItems,
      }));

      const prevPage = currentPage - 1;
      setCurrentPage(prevPage);
      setPageInputValue(prevPage.toString());
      renderPage(prevPage);
    }
  };

  const goToPage = (pageNumber) => {
    if (pageNumber < 1 || pageNumber > totalPages || pageNumber === currentPage)
      return;

    // Save current page's text items before navigating
    setAllPagesTextItems((prev) => ({
      ...prev,
      [currentPage]: textItems,
    }));

    setCurrentPage(pageNumber);
    setPageInputValue(pageNumber.toString());
    renderPage(pageNumber);
  };

  const handlePageInputChange = (e) => {
    setPageInputValue(e.target.value);
  };

  const handlePageInputSubmit = (e) => {
    e.preventDefault();
    const pageNum = parseInt(pageInputValue);
    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= totalPages) {
      goToPage(pageNum);
    } else {
      // Reset to current page if invalid
      setPageInputValue(currentPage.toString());
    }
  };

  useEffect(() => {
    if (!pdfBytes || !originalPdfDoc || textItems.length === 0) return;
    const changedItems = textItems.filter((item) => item.isChanged);
    if (changedItems.length === 0) return;

    // Debounce: wait 300ms after the last change before rendering
    const timer = setTimeout(async () => {
      // Guard: skip if a render is already in progress
      if (isRenderingRef.current) return;

      // Version stamp: lets us detect if a newer render started while we awaited
      const version = ++renderVersionRef.current;
      isRenderingRef.current = true;

      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }

        const pdfDoc = await PDFDocument.load(pdfBytes);

        // Bail out if a newer render has since been requested
        if (version !== renderVersionRef.current) return;

        const page = pdfDoc.getPages()[currentPage - 1];
        const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

        for (const item of changedItems) {
          page.drawRectangle({
            x: item.x,
            y: item.y - item.fontSize * 0.2,
            width: item.width + 10,
            height: item.fontSize + 2,
            color: rgb(1, 1, 1),
          });
          page.drawText(item.text, {
            x: item.x,
            y: item.y,
            size: item.fontSize,
            font: helveticaFont,
            color: rgb(0, 0, 0),
          });
        }

        const modifiedPdfBytes = await pdfDoc.save();

        // Check again after the second await
        if (version !== renderVersionRef.current) return;

        const pdf = await pdfjsLib.getDocument({ data: modifiedPdfBytes })
          .promise;
        const pdfPage = await pdf.getPage(currentPage);
        const viewport = pdfPage.getViewport({ scale });

        const canvas = canvasRef.current;
        if (!canvas) return;

        const context = canvas.getContext("2d");
        const dpr = window.devicePixelRatio || 1;
        canvas.width = viewport.width * dpr;
        canvas.height = viewport.height * dpr;
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        context.scale(dpr, dpr);

        renderTaskRef.current = pdfPage.render({
          canvasContext: context,
          viewport,
        });
        await renderTaskRef.current.promise;
        renderTaskRef.current = null;
      } catch (error) {
        if (error?.name !== "RenderingCancelledException") {
          console.error("Error re-rendering PDF:", error);
        }
      } finally {
        isRenderingRef.current = false;
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [textItems, pdfBytes, originalPdfDoc, scale, currentPage]);

  const exportPdf = async () => {
    if (!pdfBytes) return;

    const pdfDoc = await PDFDocument.load(pdfBytes);
    const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

    // Apply changes to all pages
    Object.keys(allPagesTextItems).forEach((pageNum) => {
      const pageNumber = parseInt(pageNum);
      const page = pdfDoc.getPages()[pageNumber - 1];
      const changedItems = allPagesTextItems[pageNum].filter(
        (item) => item.isChanged,
      );

      for (const item of changedItems) {
        page.drawRectangle({
          x: item.x,
          y: item.y - item.fontSize * 0.2,
          width: item.width + 10,
          height: item.fontSize + 2,
          color: rgb(1, 1, 1),
        });

        page.drawText(item.text, {
          x: item.x,
          y: item.y,
          size: item.fontSize,
          font: helveticaFont,
          color: rgb(0, 0, 0),
        });
      }
    });

    const modifiedPdfBytes = await pdfDoc.save();
    const blob = new Blob([modifiedPdfBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "modified_edited.pdf";
    link.click();
  };

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Left Sidebar - Page Thumbnails */}
      {pdfBytes && (
        <div className="w-64 bg-white border-r border-gray-200 shadow-lg flex flex-col">
          {/* Page Input */}
          <div className="p-4 border-b border-gray-200">
            <form
              onSubmit={handlePageInputSubmit}
              className="flex items-center gap-2"
            >
              <Hash size={18} className="text-gray-500" />
              <input
                type="text"
                value={pageInputValue}
                onChange={handlePageInputChange}
                onBlur={handlePageInputSubmit}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Page #"
              />
              <span className="text-sm text-gray-500">/ {totalPages}</span>
            </form>
          </div>

          {/* Scrollable Thumbnails */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(
              (pageNum) => (
                <div
                  key={pageNum}
                  onClick={() => goToPage(pageNum)}
                  className={`cursor-pointer border-2 rounded-lg overflow-hidden transition-all ${
                    currentPage === pageNum
                      ? "border-blue-500 shadow-lg ring-2 ring-blue-200"
                      : "border-gray-200 hover:border-blue-300 hover:shadow-md"
                  }`}
                >
                  <div className="relative bg-gray-100">
                    {pageThumbnails[pageNum] ? (
                      <img
                        src={pageThumbnails[pageNum]}
                        alt={`Page ${pageNum}`}
                        className="w-full h-auto"
                      />
                    ) : (
                      <div className="w-full aspect-[8.5/11] flex items-center justify-center text-gray-400">
                        <span className="text-sm">Loading...</span>
                      </div>
                    )}
                    <div
                      className={`absolute bottom-0 left-0 right-0 px-2 py-1 text-xs font-medium text-center ${
                        currentPage === pageNum
                          ? "bg-blue-500 text-white"
                          : "bg-gray-800/70 text-white"
                      }`}
                    >
                      Page {pageNum}
                    </div>
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleFileUpload}
      />

      {/* Main Content Area */}
      <div className={`flex-1 ${pdfBytes ? "p-8 overflow-auto" : "p-0"}`}>
        {pdfBytes ? (
          <div className="flex flex-col items-center gap-4">
            {/* Page Navigation */}
            <div className="flex items-center gap-4 bg-white px-6 py-3 rounded-lg shadow-md border border-gray-200">
              <button
                onClick={goToPreviousPage}
                disabled={currentPage === 1}
                className="p-2 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title="Previous page"
              >
                <ChevronLeft size={20} />
              </button>
              <form
                onSubmit={handlePageInputSubmit}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={pageInputValue}
                  onChange={handlePageInputChange}
                  onBlur={handlePageInputSubmit}
                  className="w-16 px-2 py-1 text-center border border-gray-300 rounded text-sm font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-gray-700">
                  of {totalPages}
                </span>
              </form>
              <button
                onClick={goToNextPage}
                disabled={currentPage === totalPages}
                className="p-2 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                title="Next page"
              >
                <ChevronRight size={20} />
              </button>
            </div>

            {/* PDF Canvas */}
            <div className="flex justify-center">
              <div
                className="relative bg-white shadow-xl border border-gray-300 overflow-hidden"
                style={{ width: dimensions.width, height: dimensions.height }}
              >
                <canvas ref={canvasRef} className="absolute top-0 left-0" />

                {textItems.map((item) => {
                  const cssLeft = item.x * scale;
                  const cssBottom = item.y * scale;
                  const cssFontSize = item.fontSize * scale;

                  if (item.text.trim() === "") return null;

                  return (
                    <div
                      key={item.id}
                      style={{
                        position: "absolute",
                        left: `${cssLeft}px`,
                        bottom: `${cssBottom}px`,
                        fontSize: `${cssFontSize}px`,
                        lineHeight: 1,
                        fontFamily: "Helvetica, sans-serif",
                        whiteSpace: "nowrap",
                        transform: "translateY(20%)",
                      }}
                      className="group"
                    >
                      {item.isEditing ? (
                        <input
                          autoFocus
                          value={item.text}
                          onChange={(e) =>
                            handleTextChange(item.id, e.target.value)
                          }
                          onBlur={() => handleBlur(item.id)}
                          onKeyDown={(e) =>
                            e.key === "Enter" && handleBlur(item.id)
                          }
                          className="bg-yellow-100 border border-blue-500 outline-none text-black"
                          style={{
                            fontSize: "inherit",
                            width: `${Math.max(item.text.length, 5)}ch`,
                          }}
                        />
                      ) : (
                        <span
                          onClick={() => handleTextClick(item.id)}
                          className={`cursor-pointer border border-transparent hover:border-blue-500 hover:bg-blue-50/50 text-transparent ${item.isChanged ? "bg-blue-50/50" : "hover:text-black"}`}
                        >
                          {item.text}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`flex items-center justify-center h-full cursor-pointer transition-colors ${
              isDragging
                ? "bg-blue-50 border-4 border-dashed border-blue-400"
                : "border-4 border-dashed border-transparent"
            }`}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onClick={handleUploadClick}
          >
            <div className="text-center text-gray-400 hover:text-gray-600 transition-colors p-12">
              <UploadCloud
                size={80}
                className={`mx-auto mb-4 ${isDragging ? "text-blue-500" : "opacity-50"}`}
              />
              <p className="text-xl font-medium mb-2">
                {isDragging ? "Drop PDF here" : "Upload a PDF"}
              </p>
              <p className="text-sm">
                Click to browse or drag and drop your PDF file
              </p>
            </div>
          </div>
        )}
      </div>

      {pdfBytes && (
        <div className="w-80 bg-white border-l border-gray-200 shadow-lg p-6 flex flex-col gap-4">
          <h2 className="text-xl font-semibold text-gray-800 mb-2">
            PDF Editor
          </h2>

          <div className="flex flex-col gap-8">
            {" "}
            <label className="cursor-pointer bg-blue-600 text-white px-4 py-3 rounded-lg flex items-center justify-center gap-2 hover:bg-blue-700 transition-colors">
              <UploadCloud size={20} />
              Upload New PDF
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={handleFileUpload}
              />
            </label>
            <div>&nbsp;</div>
            <button
              onClick={exportPdf}
              className="bg-green-600 text-white px-4 py-3 rounded-lg flex items-center justify-center gap-2 hover:bg-green-700 transition-colors"
            >
              <Download size={20} />
              Export PDF
            </button>
          </div>

          <div className="mt-4 pt-4 border-t border-gray-200">
            <h3 className="text-sm font-medium text-gray-700 mb-2">
              Instructions
            </h3>
            <ul className="text-sm text-gray-600 space-y-2">
              <li>Click on any text to edit</li>
              <li>Press Enter to save changes</li>
              <li>Use sidebar or navigation to switch pages</li>
              <li>Type page number to jump directly</li>
              <li>Changes update in real-time</li>
              <li>Export when finished</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
