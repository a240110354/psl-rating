"use client";

// The PSL rating tool: one photo in, a 0–8 score with tier, five dimension
// sub-scores and measurements. MediaPipe runs locally. The Worker scores x/y
// landmarks; only an optional written report sends a resized photo.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { type Landmark, type PslReport } from "@/lib/psl-scoring";
import type { UiStrings } from "@/lib/ui-strings";

const WASM_BASE = "/mediapipe/wasm";
const MODEL_PATH = "/mediapipe/models/face_landmarker.task";
const SAMPLE_PATH = "/images/sample-face.jpg";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const REPORT_MAX_BYTES = 1.5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Phase = "idle" | "working" | "scored" | "error";

type ReportState = "idle" | "working" | "done" | "quota" | "busy" | "notconnected" | "error";

type Props = { strings: UiStrings; privacyHref: string };

type FaceLandmarkerLike = {
  detect: (canvas: HTMLCanvasElement) => { faceLandmarks: Landmark[][] };
  close?: () => void;
};

export default function PslRatingTool({ strings, privacyHref }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [stage, setStage] = useState("");
  const [report, setReport] = useState<PslReport | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [sampleInUse, setSampleInUse] = useState(false);
  const [reportState, setReportState] = useState<ReportState>("idle");
  const [reportText, setReportText] = useState("");
  const [reportId, setReportId] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<FaceLandmarkerLike | null>(null);
  const modelPromiseRef = useRef<Promise<FaceLandmarkerLike> | null>(null);
  const ownFileRef = useRef<File | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const reportRequestRef = useRef<string>("");

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      landmarkerRef.current?.close?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadLandmarker = useCallback(async (): Promise<FaceLandmarkerLike> => {
    if (landmarkerRef.current) return landmarkerRef.current;
    if (!modelPromiseRef.current) {
      modelPromiseRef.current = (async () => {
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks(WASM_BASE);
        const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_PATH, delegate: "CPU" },
          runningMode: "IMAGE",
          numFaces: 1,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
        landmarkerRef.current = landmarker as FaceLandmarkerLike;
        return landmarkerRef.current;
      })();
      modelPromiseRef.current.catch(() => {
        modelPromiseRef.current = null;
      });
    }
    return modelPromiseRef.current;
  }, []);

  const setPreview = useCallback((url: string | null) => {
    if (previewUrlRef.current && previewUrlRef.current !== url) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = url;
    setPreviewUrl(url);
  }, []);

  const fail = useCallback((code: string, message: string) => {
    setErrorCode(code);
    setPhase("error");
    setStage("");
    setSampleInUse(false);
    // The score already shown stays: results are replaced only on success.
  }, []);

  const runPhoto = useCallback(
    async (file: File, fromSample: boolean) => {
      setErrorCode(null);
      setSampleInUse(fromSample);
      if (!fromSample) ownFileRef.current = file;
      if (!IMAGE_TYPES.includes(file.type)) {
        fail("unsupported", strings.errorUnsupported);
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        fail("too-large", strings.errorTooLarge);
        return;
      }
      setPreview(URL.createObjectURL(file));
      setPhase("working");
      setStage(strings.stageLoadModel);
      try {
        const landmarker = await loadLandmarker().catch(() => null);
        if (!landmarker) return fail("model", strings.errorModel);
        setStage(strings.stageDetect);
        const bitmap = await createImageBitmap(file);
        const long = Math.max(bitmap.width, bitmap.height);
        const scale = long > 1600 ? 1600 / long : 1;
        const canvas = canvasRef.current;
        if (!canvas) throw new Error("canvas");
        canvas.width = Math.max(2, Math.round(bitmap.width * scale));
        canvas.height = Math.max(2, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext("2d", { willReadFrequently: false });
        if (!ctx) throw new Error("2d");
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const result = landmarker.detect(canvas);
        const landmarks = result.faceLandmarks?.[0];
        if (!landmarks || landmarks.length < 400) {
          fail("no-face", strings.errorNoFace);
          return;
        }
        setStage(strings.stageScore);
        try {
          const response = await fetch("/api/psl-face-rating", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(15000),
            body: JSON.stringify({
              width: canvas.width, height: canvas.height,
              landmarks: landmarks.map(({ x, y }) => ({ x, y })),
            }),
          });
          if (response.status === 503) return fail("unavailable", strings.errorUnavailable);
          if (!response.ok) return fail("score", strings.errorScore);
          const data = await response.json();
          if (!Number.isFinite(data?.score) || !data.tier || !data.subScores || !data.measurements) {
            return fail("score", strings.errorScore);
          }
          setReport(data);
        } catch {
          return fail("score", strings.errorScore);
        }
        setPhase("scored");
        setStage("");
        setErrorCode(null);
        setReportState("idle");
        setReportText("");
        setReportId("");
      } catch (error) {
        fail("model", strings.errorModel);
      }
    },
    [fail, loadLandmarker, setPreview, strings],
  );

  const onPick = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) void runPhoto(file, false);
      event.target.value = "";
    },
    [runPhoto],
  );

  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      setDragOver(false);
      const file = event.dataTransfer.files?.[0];
      if (file) void runPhoto(file, false);
    },
    [runPhoto],
  );

  const trySample = useCallback(async () => {
    setStage(strings.sampleLoading);
    try {
      const response = await fetch(SAMPLE_PATH);
      if (!response.ok) throw new Error("sample");
      const blob = await response.blob();
      const file = new File([blob], "sample-face.jpg", { type: blob.type || "image/jpeg" });
      await runPhoto(file, true);
    } catch {
      fail("model", strings.errorModel);
    }
  }, [fail, runPhoto, strings]);

  const backToMine = useCallback(() => {
    if (ownFileRef.current) void runPhoto(ownFileRef.current, false);
  }, [runPhoto]);

  // ---- Written Full Report (the one server step, one free each day) ----

  const compressPhoto = useCallback(async (): Promise<string> => {
    const canvas = canvasRef.current;
    if (!canvas) throw new Error("canvas");
    let quality = 0.85;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    while (dataUrl.length * 0.75 > REPORT_MAX_BYTES && quality > 0.4) {
      quality -= 0.15;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    return dataUrl;
  }, []);

  const requestReport = useCallback(async () => {
    if (!report || reportState === "working") return;
    const requestId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    reportRequestRef.current = requestId;
    setReportState("working");
    try {
      const photoDataUrl = await compressPhoto();
      const response = await fetch("/api/report/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientRequestId: requestId,
          photoDataUrl,
          score: report.score,
          tier: report.tier,
          subScores: report.subScores,
          measurements: report.measurements,
        }),
      });
      if (reportRequestRef.current !== requestId) return;
      if (response.ok) {
        const data = (await response.json()) as { reportId?: string; reportText?: string };
        setReportText(String(data.reportText ?? ""));
        setReportId(String(data.reportId ?? ""));
        setReportState("done");
        return;
      }
      if (response.status === 429) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setReportState(data.error === "busy" ? "busy" : "quota");
        return;
      }
      if (response.status === 503) {
        setReportState("notconnected");
        return;
      }
      setReportState("error");
    } catch {
      if (reportRequestRef.current === requestId) setReportState("error");
    }
  }, [compressPhoto, report, reportState]);

  const downloadJson = useCallback(() => {
    if (!report) return;
    const payload = JSON.stringify(
      {
        score: report.score,
        tier: report.tier,
        subScores: report.subScores,
        measurements: report.measurements,
        generatedAt: new Date().toISOString(),
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "psl-report.json";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, [report]);

  const dataState =
    phase === "working" ? "working" : phase === "scored" ? "success" : phase === "error" ? "error" : "idle";

  const dropArea = (
    <div
      className={`psl-drop${dragOver ? " is-dragover" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      onClick={() => inputRef.current?.click()}
      role="presentation"
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        data-tool-input="photo"
        aria-label={strings.fileLabel}
        aria-describedby={previewUrl ? undefined : "psl-drop-hint"}
        onChange={onPick}
      />
      {previewUrl ? (
        // The chosen photo stays visible: the empty-state picker is replaced,
        // not left in place next to the working result.
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="psl-drop-preview" src={previewUrl} alt={strings.fileLabel} />
          <button
            type="button"
            className="psl-btn"
            onClick={(event) => {
              event.stopPropagation();
              inputRef.current?.click();
            }}
          >
            {strings.rechoosePhoto}
          </button>
        </>
      ) : (
        <>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
            <path
              d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <button type="button" className="psl-btn psl-drop-title" onClick={event => {
            event.stopPropagation();
            inputRef.current?.click();
          }}>{strings.choosePhoto}</button>
          <span className="psl-drop-hint" id="psl-drop-hint">
            {strings.dropHint} {strings.dragHere}
          </span>
        </>
      )}
    </div>
  );

  const reportBlock =
    report === null ? null : (
      <div className="psl-report">
        <h3>{strings.reportTitle}</h3>
        {reportState === "idle" ? (
          <>
            <p className="psl-report-intro">{strings.reportIntro}</p>
            <div>
              <button type="button" className="psl-btn" onClick={() => void requestReport()}>
                {strings.reportButton}
              </button>
            </div>
          </>
        ) : null}
        {reportState === "working" ? (
          <div className="psl-working" style={{ padding: "8px 0" }}>
            <div className="psl-progressbar" role="progressbar" aria-label={strings.reportWorking} aria-valuemin={0} aria-valuemax={100}>
              <div className="psl-progressbar-fill" />
            </div>
            <p className="psl-stage">{strings.reportWorking}</p>
          </div>
        ) : null}
        {reportState === "done" ? (
          <div>
            <p className="psl-report-body">{reportText}</p>
            {reportId ? (
              <p className="psl-fine">
                {strings.reportIdLabel} {reportId}
              </p>
            ) : null}
          </div>
        ) : null}
        {reportState === "quota" ? (
          <p className="psl-report-status" role="status">
            {strings.reportQuota}
          </p>
        ) : null}
        {reportState === "busy" || reportState === "error" || reportState === "notconnected" ? (
          <div className="psl-error" role="status">
            <strong>
              {reportState === "busy"
                ? strings.reportBusy
                : reportState === "notconnected"
                  ? strings.reportNotConnected
                  : strings.reportError}
            </strong>
            {reportState !== "notconnected" ? (
              <div>
                <button type="button" className="psl-link" onClick={() => void requestReport()}>
                  {strings.retry}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );

  return (
    <section
      id="psl-tool"
      className={`psl-tool capability${!report && phase !== "working" ? " is-empty" : ""}`}
      data-capability="psl-face-rating"
      data-operation="tool-spec"
      data-state={dataState}
      data-error={errorCode ?? undefined}
      aria-label={strings.toolLabel}
    >
      <canvas ref={canvasRef} hidden aria-hidden="true" />
      <div className="psl-tool-col">
        <p className="psl-col-label">{strings.fileLabel}</p>
        {dropArea}
        {phase === "error" && errorCode ? (
          <div className="psl-error" role="alert" data-tool-output="error">
            <strong>{strings.errorTryAnother}</strong>
            <span>
              {errorCode === "unavailable" ? strings.errorUnavailable
                : errorCode === "score" ? strings.errorScore
                : errorCode === "no-face"
                ? strings.errorNoFace
                : errorCode === "unsupported"
                  ? strings.errorUnsupported
                  : errorCode === "too-large"
                    ? strings.errorTooLarge
                    : strings.errorModel}
            </span>
          </div>
        ) : null}
        <div className="psl-sample-row">
          {!sampleInUse ? (
            <button type="button" className="psl-link" data-shipsite-sample="face" onClick={() => void trySample()}>
              {strings.trySample}
            </button>
          ) : ownFileRef.current ? (
            <button type="button" className="psl-link" onClick={backToMine}>
              {strings.backToMine}
            </button>
          ) : (
            <span className="psl-fine">{strings.sampleNote}</span>
          )}
        </div>
        {report && phase !== "working" && !sampleInUse ? reportBlock : null}
      </div>
      <div className="psl-tool-col">
        {phase === "working" ? (
          <div className="psl-working">
            <div
              className="psl-progressbar"
              role="progressbar"
              aria-label={stage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="psl-progressbar-fill" />
            </div>
            <p className="psl-stage">{stage}</p>
          </div>
        ) : report ? (
          <div className="psl-in psl-score-card">
            <div className="psl-score-line">
              <span className="psl-score-value">{report.score.toFixed(1)}</span>
              <span className="psl-score-out">{strings.scoreOutOf}</span>
              <span className="psl-tier">
                <span className="psl-tier-label">{strings.tierLabel}</span>
                {report.tier}
              </span>
            </div>
            <div className="psl-bars">
              <p className="psl-col-label">{strings.dimensionTitle}</p>
              {(
                [
                  ["symmetry", strings.subScores.symmetry],
                  ["facialThirds", strings.subScores.facialThirds],
                  ["eyeArea", strings.subScores.eyeArea],
                  ["jawline", strings.subScores.jawline],
                  ["midface", strings.subScores.midface],
                ] as const
              ).map(([key, label]) => (
                <div className="psl-bar-row" key={key}>
                  <span className="psl-bar-name">{label}</span>
                  <div
                    className="psl-bar-track"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={report.subScores[key]}
                    aria-label={label}
                  >
                    <div className="psl-bar-fill" style={{ width: `${report.subScores[key]}%` }} />
                  </div>
                  <span className="psl-bar-value">{report.subScores[key]}</span>
                </div>
              ))}
            </div>
            <div>
              <p className="psl-col-label">{strings.measurementTitle}</p>
              <dl className="psl-measurements">
                <div>
                  <dt>{strings.measurements.faceWidth}</dt>
                  <dd>{report.measurements.faceWidthPx}px</dd>
                </div>
                <div>
                  <dt>{strings.measurements.faceHeight}</dt>
                  <dd>{report.measurements.faceHeightPx}px</dd>
                </div>
                <div>
                  <dt>{strings.measurements.symmetryIndex}</dt>
                  <dd>{report.measurements.symmetryIndex.toFixed(3)}</dd>
                </div>
                <div>
                  <dt>{strings.measurements.thirds}</dt>
                  <dd>
                    {report.measurements.thirds.map((t) => t.toFixed(2)).join(" / ")}
                  </dd>
                </div>
                <div>
                  <dt>{strings.measurements.interocular}</dt>
                  <dd>{report.measurements.interocularRatio.toFixed(3)}</dd>
                </div>
                <div>
                  <dt>{strings.measurements.canthalTilt}</dt>
                  <dd>{report.measurements.canthalTiltDeg.toFixed(1)}°</dd>
                </div>
                <div>
                  <dt>{strings.measurements.jawToCheek}</dt>
                  <dd>{report.measurements.jawToCheekRatio.toFixed(3)}</dd>
                </div>
                <div>
                  <dt>{strings.measurements.midfaceRatio}</dt>
                  <dd>{report.measurements.midfaceRatio.toFixed(3)}</dd>
                </div>
              </dl>
            </div>

            <div className="psl-result-actions">
              <button type="button" className="psl-link" data-shipsite-export="json" onClick={downloadJson}>
                {strings.downloadJson}
              </button>
              <span className="psl-fine">
                {strings.resultNote}{" "}
                <a href={privacyHref}>{strings.privacyPolicyLink}</a>.
              </span>
            </div>
            <details className="psl-json">
              <summary>{strings.viewJson}</summary>
              <pre data-tool-output="">{JSON.stringify({
                  score: report.score,
                  tier: report.tier,
                  subScores: report.subScores,
                  measurements: report.measurements,
                })}</pre>
            </details>
          </div>
        ) : null}
      </div>
    </section>
  );
}
