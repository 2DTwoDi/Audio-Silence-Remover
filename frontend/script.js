const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const fileName = document.getElementById('fileName');
const fileDetails = document.getElementById('fileDetails');
const sliderContainer = document.getElementById('sliderContainer');
const originalSection = document.getElementById('originalSection');
const processedSection = document.getElementById('processedSection');
const processing = document.getElementById('processing');
const processBtn = document.getElementById('processBtn');
const resetBtn = document.getElementById('resetBtn');
const downloadBtn = document.getElementById('downloadBtn');

const threshold = document.getElementById('threshold');
const thresholdValue = document.getElementById('thresholdValue');
const duration = document.getElementById('duration');
const durationValue = document.getElementById('durationValue');
const plotFlag = document.getElementById('plotFlag');

const originalCanvas = document.getElementById('originalWaveform');
const processedCanvas = document.getElementById('processedWaveform');
const playOriginal = document.getElementById('playOriginal');
const playProcessed = document.getElementById('playProcessed');
const originalTime = document.getElementById('originalTime');
const processedTime = document.getElementById('processedTime');

let audioContext;
let originalBuffer;
let processedBuffer;
let originalSource;
let processedSource;
let originalStartTime = 0;
let processedStartTime = 0;
let originalPausedAt = 0;
let processedPausedAt = 0;

// Upload area interactions
uploadArea.addEventListener('click', () => fileInput.click());

uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('drag-over');
});

uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('drag-over');
});

uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    const files = e.dataTransfer.files;
    if (files.length > 0) {
        handleFile(files[0]);
    }
});

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        handleFile(e.target.files[0]);
    }
});

// Slider updates
threshold.addEventListener('input', (e) => {
    thresholdValue.textContent = e.target.value;
});

duration.addEventListener('input', (e) => {
    durationValue.textContent = `${e.target.value}s`;
});

async function handleFile(file) {
    if (!file.type.startsWith('audio/')) {
        alert('Please upload an audio file');
        return;
    }

    fileName.textContent = file.name;
    fileDetails.textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB`;
    fileInfo.classList.add('active');
    sliderContainer.classList.add('active');
    processBtn.disabled = false;

    audioContext = new (window.AudioContext || window.webkitAudioContext)();

    const arrayBuffer = await file.arrayBuffer();
    originalBuffer = await audioContext.decodeAudioData(arrayBuffer);

    drawWaveform(originalCanvas, originalBuffer);
    originalSection.classList.add('active');
}

function drawWaveform(canvas, buffer) {
    const ctx = canvas.getContext('2d');
    const width = canvas.width = canvas.offsetWidth * 2;
    const height = canvas.height = canvas.offsetHeight * 2;

    ctx.clearRect(0, 0, width, height);

    const data = buffer.getChannelData(0);
    const step = Math.ceil(data.length / width);
    const amp = height / 2;

    ctx.fillStyle = '#667eea';
    ctx.beginPath();

    for (let i = 0; i < width; i++) {
        let min = 1.0;
        let max = -1.0;

        for (let j = 0; j < step; j++) {
            const datum = data[(i * step) + j];
            if (datum < min) min = datum;
            if (datum > max) max = datum;
        }

        ctx.fillRect(i, (1 + min) * amp, 1, Math.max(1, (max - min) * amp));
    }
}

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

playOriginal.addEventListener('click', () => {
    if (originalSource) {
        stopAudio('original');
    } else {
        playAudio('original');
    }
});

playProcessed.addEventListener('click', () => {
    if (processedSource) {
        stopAudio('processed');
    } else {
        playAudio('processed');
    }
});

function playAudio(type) {
    const buffer = type === 'original' ? originalBuffer : processedBuffer;
    const btn = type === 'original' ? playOriginal : playProcessed;
    const timeDisplay = type === 'original' ? originalTime : processedTime;

    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(audioContext.destination);

    const pausedAt = type === 'original' ? originalPausedAt : processedPausedAt;
    const startTime = audioContext.currentTime - pausedAt;

    if (type === 'original') {
        originalSource = source;
        originalStartTime = startTime;
    } else {
        processedSource = source;
        processedStartTime = startTime;
    }

    source.start(0, pausedAt);
    btn.textContent = '⏸';

    const updateTime = setInterval(() => {
        const currentTime = audioContext.currentTime - (type === 'original' ? originalStartTime : processedStartTime);
        if (currentTime >= buffer.duration) {
            stopAudio(type);
            clearInterval(updateTime);
        } else {
            timeDisplay.textContent = `${formatTime(currentTime)} / ${formatTime(buffer.duration)}`;
        }
    }, 100);

    source.onended = () => {
        clearInterval(updateTime);
        if (type === 'original') {
            originalPausedAt = 0;
        } else {
            processedPausedAt = 0;
        }
    };
}

function stopAudio(type) {
    const source = type === 'original' ? originalSource : processedSource;
    const btn = type === 'original' ? playOriginal : playProcessed;
    const timeDisplay = type === 'original' ? originalTime : processedTime;

    if (source) {
        const elapsed = audioContext.currentTime - (type === 'original' ? originalStartTime : processedStartTime);

        if (type === 'original') {
            originalPausedAt = elapsed;
            originalSource.stop();
            originalSource = null;
        } else {
            processedPausedAt = elapsed;
            processedSource.stop();
            processedSource = null;
        }

        btn.textContent = '▶';
    }
}

processBtn.addEventListener('click', async () => {
    processing.classList.add('active');
    processBtn.disabled = true;

    try {
        // ensure we have a file selected
        const file = fileInput.files[0];
        if (!file) throw new Error('No file selected.');

        // prepare form
        const formData = new FormData();
        formData.append('file', file);
        formData.append('length', duration.value);
        formData.append('threshold', threshold.value);
        formData.append('plot', plotFlag.checked ? '1' : '0');

        // call backend
        const response = await fetch('http://localhost:8000/proccess_audio/', {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            // try to get error details from JSON
            let txt = await response.text();
            try { txt = JSON.parse(txt); } catch (_) {}
            throw new Error(`Processing failed: ${response.status} ${response.statusText} - ${JSON.stringify(txt)}`);
        }

        const result = await response.json();
        console.log('backend result:', result);
        if (!result.output_file) throw new Error('Backend did not return output_file');

        // fetch processed audio
        const audioResponse = await fetch(`http://localhost:8000/download/${result.output_file}`);
        if (!audioResponse.ok) {
            let txt = await audioResponse.text();
            throw new Error(`Download failed: ${audioResponse.status} ${audioResponse.statusText} - ${txt}`);
        }

        const contentType = audioResponse.headers.get('content-type') || 'unknown';
        const contentLength = audioResponse.headers.get('content-length') || 'unknown';
        console.log('download headers:', { contentType, contentLength });

        const audioBlob = await audioResponse.blob();
        console.log('downloaded blob size:', audioBlob.size);

        // Guarantee AudioContext exists / resumed
        await ensureAudioContext();

        // If the server returned WAV content-type we try decodeAudioData (most reliable)
        if ((contentType.includes('wav') || contentType.includes('wave') || result.output_file.toLowerCase().endsWith('.wav'))) {
            const arrayBuffer = await audioBlob.arrayBuffer();
            try {
                // try modern promise-based decode
                processedBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
                drawWaveform(processedCanvas, processedBuffer);

                // update UI
                downloadBtn.dataset.outputFile = result.output_file;
                processing.classList.remove('active');
                processedSection.classList.add('active');
                downloadBtn.style.display = 'block';
                processBtn.disabled = false;
                console.log('Processed audio decoded and waveform drawn.');
                return;
            } catch (decodeErr) {
                console.warn('decodeAudioData failed for WAV (unexpected):', decodeErr);
                // fallthrough to audio element fallback
            }
        }

        // FALLBACK for non-WAV or decode failure (MP3, AAC, etc.)
        // Use <audio> element for playback and still allow download. Waveform drawing may not work.
        console.warn('Server returned non-WAV or decodeAudioData failed; using <audio> fallback for playback. To draw waveform reliably, return PCM WAV from server.');

        // create an audio element for playback (keeps UI usable)
        const url = URL.createObjectURL(audioBlob);
        let fallbackAudio = document.getElementById('processedAudioFallback');
        if (!fallbackAudio) {
            fallbackAudio = document.createElement('audio');
            fallbackAudio.id = 'processedAudioFallback';
            fallbackAudio.controls = true;
            processedSection.appendChild(fallbackAudio);
        }
        fallbackAudio.src = url;
        fallbackAudio.load();

        // Attempt to display duration once metadata loads
        fallbackAudio.addEventListener('loadedmetadata', () => {
            processedTime.textContent = `0:00 / ${formatTime(fallbackAudio.duration)}`;
        }, { once: true });

        // update UI and store download filename
        downloadBtn.dataset.outputFile = result.output_file;
        processing.classList.remove('active');
        processedSection.classList.add('active');
        downloadBtn.style.display = 'block';
        processBtn.disabled = false;

    } catch (error) {
        console.error(error);
        alert('Error processing audio: ' + (error.message || error));
        processing.classList.remove('active');
        processBtn.disabled = false;
    }
});



downloadBtn.addEventListener('click', async () => {
    try {
        const outputFile = downloadBtn.dataset.outputFile;

        // Fetch the processed file from backend
        const response = await fetch(`http://localhost:8000/download/${outputFile}`);
        const blob = await response.blob();

        // Create download link
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = outputFile;
        a.click();
        URL.revokeObjectURL(url);
    } catch (error) {
        alert('Error downloading file: ' + error.message);
    }
});



resetBtn.addEventListener('click', () => {
    fileInput.value = '';
    fileInfo.classList.remove('active');
    sliderContainer.classList.remove('active');
    originalSection.classList.remove('active');
    processedSection.classList.remove('active');
    processing.classList.remove('active');
    downloadBtn.style.display = 'none';
    processBtn.disabled = true;

    if (originalSource) stopAudio('original');
    if (processedSource) stopAudio('processed');

    originalBuffer = null;
    processedBuffer = null;
    originalPausedAt = 0;
    processedPausedAt = 0;
});


async function ensureAudioContext() {
    if (!audioContext) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) throw new Error('Web Audio API not supported in this browser');
        audioContext = new AudioCtx();
    }
    if (audioContext.state === 'suspended') {
        try { await audioContext.resume(); } catch (e) { console.warn('AudioContext resume failed', e); }
    }
}