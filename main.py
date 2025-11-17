import torch
import os
import tempfile
import mimetypes
from fastapi import FastAPI, File, UploadFile, Form, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware

if torch.cuda.is_available():
    from silence_remover_gpu import (get_args, get_audio_file, cumulative,
                                     sil_det, sqnc_indx, plotter, audio_export)
else:
    from silence_remover import (get_args, get_audio_file, cumulative,
                                     sil_det, sqnc_indx, plotter, audio_export)

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # restrict in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

PROCESSED_FILES = {}

@app.post("/proccess_audio/")
async def proccess_audio(
    file: UploadFile = File(...),
    length: float = Form(0.5),
    threshold: int = Form(3000),
    plot: int = Form(0)
):
    tmp_path = None
    try:
        # Save uploaded file to a temporary location (keep extension)
        suffix = os.path.splitext(file.filename)[1] or ".tmp"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(await file.read())
            tmp_path = tmp.name

        # build args and call processing functions
        args = [tmp_path, str(length), str(threshold), str(plot)]
        file_name, out_file_base, length, threshold, plot_flag = get_args(args)

        # run the pipeline (mirrors your previous inline code)
        right, left, frame_rate = get_audio_file(file_name)
        cumulative_arr = cumulative(right, left)
        npArr, convArr = sil_det(right, left, cumulative_arr, length, frame_rate, threshold)

        if plot_flag:
            indx = sqnc_indx(convArr)
            plotter(npArr, threshold, indx, frame_rate)

        # Export to a real file path (WAV) using audio_export and get actual path
        # out_file_base from get_args already includes .wav in the recommended change above
        actual_output_path = audio_export(npArr, frame_rate, out_file_base)

        if not os.path.exists(actual_output_path):
            raise HTTPException(status_code=500, detail=f"Processing produced no output file: {actual_output_path}")

        output_filename = os.path.basename(actual_output_path)
        PROCESSED_FILES[output_filename] = actual_output_path

        return {"output_file": output_filename, "message": "Processing completed successfully"}

    except Exception as e:
        # raise HTTPException so client receives proper JSON + status
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        # Clean up the temporary input file (uploaded)
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


@app.get("/download/{filename}")
async def download_file(filename: str):
    """Download the processed audio file"""
    if filename not in PROCESSED_FILES:
        raise HTTPException(status_code=404, detail="File not found")

    file_path = PROCESSED_FILES[filename]
    if not os.path.exists(file_path):
        # cleanup the mapping if file truly gone
        PROCESSED_FILES.pop(filename, None)
        raise HTTPException(status_code=404, detail="File not found on disk")

    mime_type, _ = mimetypes.guess_type(file_path)
    if not mime_type:
        mime_type = "application/octet-stream"

    return FileResponse(path=file_path, filename=filename, media_type=mime_type)


@app.delete("/cleanup/{filename}")
async def cleanup_file(filename: str):
    """Clean up processed file after download"""
    if filename in PROCESSED_FILES:
        file_path = PROCESSED_FILES[filename]
        if os.path.exists(file_path):
            os.remove(file_path)
        del PROCESSED_FILES[filename]
        return {"message": "File cleaned up successfully"}
    raise HTTPException(status_code=404, detail="File not found")
