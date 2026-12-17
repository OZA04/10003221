window.addEventListener("DOMContentLoaded", () => {
  const MODEL_URL = "https://teachablemachine.withgoogle.com/models/3MmOMLcbX/";
  const NUMBERS = ["1", "2", "3", "4", "5", "6", "7"];
  const PROB_THRESHOLD = 0.8;
  const READY_DELAY_MS = 3000; // 다음 문제 표시 후 인식 시작 전 3초 준비 시간
  const GAME_DURATION_SEC = 60; // 60초 타이머

  const btnWebcam = document.getElementById("btn-webcam");
  const btnPhoto = document.getElementById("btn-photo");
  const btnStart = document.getElementById("btn-start");
  const btnStop = document.getElementById("btn-stop");
  const photoBox = document.getElementById("photo-box");
  const fileInput = document.getElementById("file-input");
  const fileNameEl = document.getElementById("file-name");
  const targetNumberEl = document.getElementById("target-number");
  const resultTextEl = document.getElementById("result-text");
  const statusEl = document.getElementById("status");
  const previewArea = document.getElementById("preview-area");
  const streakBadge = document.getElementById("streak-badge");
  const streakCountEl = document.getElementById("streak-count");
  const timerBadge = document.getElementById("timer-badge");
  const timerCountEl = document.getElementById("timer-count");

  let mode = "webcam";
  let model = null;
  let webcam = null;
  let isWebcamRunning = false;
  let isStartingWebcam = false;
  let currentTarget = null;
  let isInputLocked = false;
  let streak = 0;

  let timeLeft = GAME_DURATION_SEC;
  let timerInterval = null;
  let readyTimeout = null;
  let countdownInterval = null;
  let isGameActive = false;

  function clearReadyTimers() {
    if (readyTimeout) {
      clearTimeout(readyTimeout);
      readyTimeout = null;
    }
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }

  function updateTimerUI() {
    if (timerCountEl) timerCountEl.textContent = timeLeft;
    if (timerBadge) {
      if (timeLeft <= 10) {
        timerBadge.classList.add("urgent");
      } else {
        timerBadge.classList.remove("urgent");
      }
    }
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function stopGame(message, messageType = "normal") {
    stopTimer();
    clearReadyTimers();
    isGameActive = false;
    isInputLocked = false;
    stopWebcam();
    if (btnStop) btnStop.disabled = true;
    setStatusMessage(message, messageType);
  }

  function startTimer() {
    stopTimer();
    timeLeft = GAME_DURATION_SEC;
    isGameActive = true;
    if (btnStop) btnStop.disabled = false;
    updateTimerUI();

    timerInterval = setInterval(() => {
      timeLeft -= 1;
      updateTimerUI();

      if (timeLeft <= 0) {
        stopGame("⏰ 60초가 종료되었습니다! [시작] 버튼을 눌러 다시 도전하세요.", "wrong");
      }
    }, 1000);
  }

  function updateStreakUI(isCorrect) {
    if (!streakCountEl || !streakBadge) return;
    streakCountEl.textContent = streak;
    if (streak > 0) {
      streakBadge.classList.add("active");
    } else {
      streakBadge.classList.remove("active");
    }

    if (isCorrect) {
      streakBadge.classList.remove("pop");
      void streakBadge.offsetWidth;
      streakBadge.classList.add("pop");
      setTimeout(() => {
        streakBadge.classList.remove("pop");
      }, 260);
    }
  }

  function setStatusMessage(msg, type = "normal") {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.remove("wrong-msg", "hit-msg");
    if (type === "wrong") statusEl.classList.add("wrong-msg");
    if (type === "hit") statusEl.classList.add("hit-msg");
  }

  function clearPhotoPreview() {
    if (fileInput) fileInput.value = "";
    if (fileNameEl) fileNameEl.textContent = "선택된 파일 없음";
    if (mode === "photo" && previewArea) {
      previewArea.innerHTML = "다음 문제의 사진을 선택해 주세요";
    }
  }

  if (btnWebcam) {
    btnWebcam.addEventListener("click", async () => {
      mode = "webcam";
      btnWebcam.classList.add("active");
      if (btnPhoto) btnPhoto.classList.remove("active");
      if (photoBox) photoBox.classList.add("hidden");
      setStatusMessage("웹캠 모드 선택됨");

      if (model && isGameActive && !isWebcamRunning) {
        await startWebcam();
      } else if (!isWebcamRunning && previewArea) {
        previewArea.innerHTML = "여기에 웹캠 또는 사진이 표시됩니다";
      }
    });
  }

  if (btnPhoto) {
    btnPhoto.addEventListener("click", () => {
      mode = "photo";
      btnPhoto.classList.add("active");
      if (btnWebcam) btnWebcam.classList.remove("active");
      if (photoBox) photoBox.classList.remove("hidden");
      stopWebcam();
      if (previewArea) previewArea.innerHTML = "사진을 선택해 주세요";
      setStatusMessage("사진 모드 선택됨 - 사진을 선택해 주세요.");
    });
  }

  if (btnStart) {
    btnStart.addEventListener("click", async () => {
      setStatusMessage("모델 불러오는 중...");
      clearReadyTimers();

      try {
        if (typeof tmImage === "undefined") {
          throw new Error("Teachable Machine 스크립트가 아직 로드되지 않았습니다. 인터넷 연결이나 새로고침을 확인해 주세요.");
        }
        if (!model) {
          model = await tmImage.load(MODEL_URL + "model.json", MODEL_URL + "metadata.json");
        }

        streak = 0;
        updateStreakUI(false);
        isInputLocked = false;
        setNextTarget();
        startTimer();

        if (mode === "webcam") {
          await startWebcam();
        } else {
          clearPhotoPreview();
          setStatusMessage("준비 완료! 60초 안에 사진을 선택해 보세요.");
        }
      } catch (err) {
        console.error(err);
        stopGame("오류: " + err.message, "wrong");
      }
    });
  }

  if (btnStop) {
    btnStop.addEventListener("click", () => {
      if (!isGameActive) return;
      stopGame("연습을 중지했습니다. [시작] 버튼을 눌러 다시 시작하세요.");
      if (resultTextEl) resultTextEl.textContent = "-";
    });
  }

  async function startWebcam() {
    if (isWebcamRunning || isStartingWebcam) return;
    isStartingWebcam = true;
    try {
      webcam = new tmImage.Webcam(340, 340, true);
      await webcam.setup();
      await webcam.play();
      if (previewArea) {
        previewArea.innerHTML = "";
        previewArea.appendChild(webcam.canvas);
      }
      isWebcamRunning = true;
      if (!isInputLocked) {
        setStatusMessage("실시간 인식 중...");
      }
      requestAnimationFrame(webcamLoop);
    } catch (err) {
      console.error(err);
      setStatusMessage("웹캠을 열 수 없습니다. 사진 모드를 이용해 보세요.", "wrong");
    } finally {
      isStartingWebcam = false;
    }
  }

  function stopWebcam() {
    isWebcamRunning = false;
    if (webcam) {
      try {
        webcam.stop();
      } catch (_) {}
    }
  }

  async function webcamLoop() {
    if (!isWebcamRunning || mode !== "webcam" || !webcam) return;
    try {
      webcam.update();
      await predictAndCheck(webcam.canvas, true);
    } catch (err) {
      console.error(err);
    }
    if (isWebcamRunning && mode === "webcam") {
      requestAnimationFrame(webcamLoop);
    }
  }

  if (fileInput) {
    fileInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      if (!isGameActive) {
        setStatusMessage("먼저 [시작] 버튼을 눌러 게임을 시작해 주세요.", "wrong");
        fileInput.value = "";
        return;
      }

      if (isInputLocked) {
        setStatusMessage("잠시 준비 중입니다! 3초 후 사진을 올려주세요.", "wrong");
        fileInput.value = "";
        return;
      }

      if (fileNameEl) fileNameEl.textContent = file.name;

      const reader = new FileReader();
      reader.onload = () => {
        const img = document.createElement("img");
        img.src = reader.result;
        img.onload = async () => {
          if (previewArea) {
            previewArea.innerHTML = "";
            previewArea.appendChild(img);
          }

          if (!model || !isGameActive) {
            setStatusMessage("먼저 [시작] 버튼을 눌러 게임을 시작해 주세요.", "wrong");
            return;
          }
          if (!currentTarget) {
            setNextTarget();
          }
          await predictAndCheck(img, false);
        };
      };
      reader.readAsDataURL(file);
    });
  }

  function setNextTarget() {
    const candidates = NUMBERS.filter((n) => n !== currentTarget);
    currentTarget = candidates[Math.floor(Math.random() * candidates.length)];
    if (targetNumberEl) {
      targetNumberEl.textContent = currentTarget;
      targetNumberEl.classList.remove("hit", "wrong");
    }
    if (resultTextEl) resultTextEl.textContent = "-";
  }

  function goToNextQuestionWithCooldown(isCorrect) {
    clearReadyTimers();
    isInputLocked = true;

    const resultPrefix = isCorrect ? "정답!" : "틀렸습니다.";
    const resultType = isCorrect ? "hit" : "wrong";

    if (isCorrect) {
      streak += 1;
      updateStreakUI(true);
    } else {
      streak = 0;
      updateStreakUI(false);
    }

    clearPhotoPreview();
    setNextTarget();

    let remainSec = Math.ceil(READY_DELAY_MS / 1000);
    setStatusMessage(`${resultPrefix} 다음 문제 준비 (${remainSec}초 후 입력 가능)`, resultType);

    countdownInterval = setInterval(() => {
      if (!isGameActive) {
        clearReadyTimers();
        return;
      }
      remainSec -= 1;
      if (remainSec > 0) {
        setStatusMessage(`${resultPrefix} 다음 문제 준비 (${remainSec}초 후 입력 가능)`, resultType);
      }
    }, 1000);

    readyTimeout = setTimeout(() => {
      clearReadyTimers();
      if (!isGameActive) return;
      isInputLocked = false;
      setStatusMessage(
        mode === "webcam"
          ? "지금 수어를 보여주세요! (실시간 인식 중)"
          : "지금 새 사진을 선택해 주세요!"
      );
    }, READY_DELAY_MS);
  }

  async function predictAndCheck(source, isContinuousWebcam) {
    if (!model || !currentTarget || isInputLocked || !isGameActive) return;

    const preds = await model.predict(source);
    preds.sort((a, b) => b.probability - a.probability);
    const top = preds[0];
    const pct = (top.probability * 100).toFixed(1);

    if (resultTextEl) resultTextEl.textContent = `${top.className} (${pct}%)`;

    const isCorrect =
      top.className.includes(currentTarget) && top.probability >= PROB_THRESHOLD;

    if (!isContinuousWebcam) {
      goToNextQuestionWithCooldown(isCorrect);
      return;
    }

    if (isCorrect) {
      goToNextQuestionWithCooldown(true);
    } else if (top.probability >= PROB_THRESHOLD && !top.className.includes(currentTarget)) {
      goToNextQuestionWithCooldown(false);
    }
  }
});