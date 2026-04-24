import { useState, useRef, useEffect } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Download, UploadCloud } from "lucide-react";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export default function PdfEditor() {
  const [pdfBytes, setPdfBytes] = useState(null);
  const [textItems, setTextItems] = useState([]);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [scale, setScale] = useState(1.5);
  const [originalPdfDoc, setOriginalPdfDoc] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  const processFile = async (file) => {
    if (!file || file.type !== "application/pdf") return;

    const arrayBuffer = await file.arrayBuffer();
    const pdfBytesCopy = arrayBuffer.slice(0);
    setPdfBytes(pdfBytesCopy);

    const pdfDoc = await PDFDocument.load(pdfBytesCopy);
    setOriginalPdfDoc(pdfDoc);

    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const page = await pdf.getPage(1);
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

    await page.render({ canvasContext: context, viewport }).promise;

    const textContent = await page.getTextContent();
    const extractedItems = textContent.items.map((item, index) => {
      const tx = item.transform;
      return {
        id: index,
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

    setTextItems(extractedItems);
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
    setTextItems((items) =>
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              text: newText,
              isChanged: newText !== item.originalText,
            }
          : item,
      ),
    );
  };

  const handleBlur = (id) => {
    setTextItems((items) =>
      items.map((item) =>
        item.id === id ? { ...item, isEditing: false } : item,
      ),
    );
  };

  useEffect(() => {
    if (!pdfBytes || !originalPdfDoc || textItems.length === 0) return;

    const renderPdf = async () => {
      try {
        const pdfDoc = await PDFDocument.load(pdfBytes);
        const page = pdfDoc.getPages()[0];
        const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

        const changedItems = textItems.filter((item) => item.isChanged);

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

        const pdf = await pdfjsLib.getDocument({ data: modifiedPdfBytes })
          .promise;
        const pdfPage = await pdf.getPage(1);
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

        await pdfPage.render({ canvasContext: context, viewport }).promise;
      } catch (error) {
        console.error("Error re-rendering PDF:", error);
      }
    };

    renderPdf();
  }, [textItems, pdfBytes, originalPdfDoc, scale]);

  const exportPdf = async () => {
    if (!pdfBytes) return;

    const pdfDoc = await PDFDocument.load(pdfBytes);
    const page = pdfDoc.getPages()[0];
    const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const changedItems = textItems.filter((item) => item.isChanged);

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
    const blob = new Blob([modifiedPdfBytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "modified_edited.pdf";
    link.click();
  };

  return (
    <div className="min-h-screen bg-gray-50 flex">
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
          <div className="flex justify-center p-8">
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
              <li>Changes update in real-time</li>
              <li>Export when finished</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
