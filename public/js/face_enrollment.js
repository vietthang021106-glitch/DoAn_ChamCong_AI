(() => {
    const root = document.querySelector('[data-face-enrollment]');
    if (!root) return;

    const employeeId = root.dataset.employeeId;
    const csrfToken = root.dataset.csrf;
    const sampleCount = Number(root.dataset.faceCount || 0);
    const section = root.closest('.face-management');
    const startButton = section.querySelector('[data-face-start]');
    const dialogCloseButton = root.querySelector('[data-face-dialog-close]');
    const deleteButton = section.querySelector('[data-face-delete]');
    const deviceSelect = section.querySelector('[data-face-device]');
    const modeSelect = section.querySelector('[data-face-mode]');
    const cancelButton = root.querySelector('[data-face-cancel]');
    const completeButton = root.querySelector('[data-face-complete]');
    const captureButton = root.querySelector('[data-face-capture]');
    const manualFallbackButton = root.querySelector('[data-face-manual-fallback]');
    const terminalLink = root.querySelector('[data-face-terminal-link]');
    const camera = root.querySelector('[data-face-camera]');
    const cameraEmpty = root.querySelector('[data-face-camera-empty]');
    const cameraRetryButton = root.querySelector('[data-face-camera-retry]');
    const cameraWrap = root.querySelector('.face-enrollment-camera-wrap');
    const stepLabel = root.querySelector('[data-face-step]');
    const feedback = root.querySelector('[data-face-feedback]');
    const poseList = root.querySelector('[data-face-pose-list]');
    const guide = root.querySelector('[data-face-guide]');
    const thumbnails = [...root.querySelectorAll('[data-pose-thumb]')];
    const enrollmentUi = window.AI1EnrollmentUI;
    const result = section.querySelector('[data-face-result]');
    const poses = [
        { key: 'frontal', label: 'Chính diện' },
        { key: 'left', label: 'Nghiêng trái' },
        { key: 'right', label: 'Nghiêng phải' },
        { key: 'up', label: 'Ngẩng nhẹ' },
        { key: 'down', label: 'Cúi nhẹ' },
    ];
    const poseName = (key) => poses.find((pose) => pose.key === key)?.label || ({
        no_face: 'Không có khuôn mặt',
        multiple_faces: 'Có nhiều khuôn mặt',
        unknown: 'Chưa xác định',
        between: 'Chưa đúng hướng',
    }[key] || key || 'Chưa xác định');

    let captured = 0;
    let running = false;
    let busy = false;
    let poseTimer = null;
    let frameTimer = null;
    let cameraEnabled = false;
    let cameraFetchBusy = false;
    let cameraRetryDelay = 1500;
    let cameraObjectUrl = null;
    let activeMode = 'AUTO';
    let duplicateCheckStatus = null;
    let demoDuplicateBypassAvailable = false;
    let enrollmentSessionOpen = false;
    let startRequestPending = false;
    let completeBusy = false;

    const stopPosePolling = () => {
        running = false;
        if (poseTimer !== null) {
            window.clearInterval(poseTimer);
            poseTimer = null;
        }
    };

    const post = async (action, values = {}) => {
        const body = new URLSearchParams({ _csrf_token: csrfToken, ...values });
        const response = await fetch(`/?action=${action}&id=${encodeURIComponent(employeeId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body,
            credentials: 'same-origin',
            cache: 'no-store',
        });
        let payload;
        try {
            payload = await response.json();
        } catch {
            throw new Error('Phản hồi từ máy chủ không hợp lệ.');
        }
        if (!response.ok && !payload.message) {
            throw new Error('Không thể hoàn tất yêu cầu.');
        }
        return { response, payload };
    };

    const cancelOpenEnrollmentSession = async ({ discardCompleted = false } = {}) => {
        const { response, payload } = await post('face_enrollment_cancel',
            discardCompleted ? { discard_completed: '1' } : {});
        if (!response.ok || !payload.success) {
            throw new Error(payload.message || 'Không thể hủy phiên đăng ký.');
        }
        enrollmentSessionOpen = false;
    };

    const releaseEnrollmentSessionOnPageExit = () => {
        if (!enrollmentSessionOpen) return;
        stopPosePolling();
        // A completed five-pose batch is already held in the PHP session. Keep it
        // available for confirmation/recovery instead of cancelling it on reload.
        if (captured >= poses.length) return;
        enrollmentSessionOpen = false;
        const url = `/?action=face_enrollment_cancel&id=${encodeURIComponent(employeeId)}`;
        const body = new URLSearchParams({ _csrf_token: csrfToken }).toString();
        const queued = navigator.sendBeacon
            && navigator.sendBeacon(url, new Blob([body], {
                type: 'application/x-www-form-urlencoded;charset=UTF-8',
            }));
        if (!queued) {
            fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                body,
                credentials: 'same-origin',
                cache: 'no-store',
                keepalive: true,
            }).catch(() => {});
        }
    };

    window.addEventListener('pagehide', releaseEnrollmentSessionOnPageExit);

    const showResult = (message, kind = 'info') => {
        result.textContent = message;
        result.className = `notice face-enrollment-result notice--${kind}`;
        result.hidden = false;
    };

    const duplicateUnavailableReason = (reason) => ({
        THRESHOLD_NOT_CALIBRATED: 'chưa có ngưỡng chống trùng được hiệu chỉnh.',
        THRESHOLD_MISSING: 'chưa cấu hình ngưỡng chống trùng riêng.',
        THRESHOLD_INVALID: 'ngưỡng chống trùng không hợp lệ.',
        THRESHOLD_NOT_VALIDATED: 'ngưỡng hiện tại chưa được xác nhận bằng dữ liệu gán nhãn.',
        CALIBRATION_REPORT_MISSING: 'chưa có báo cáo hiệu chỉnh; cần chạy công cụ calibration trên bộ ảnh genuine/impostor có nhãn.',
        CALIBRATION_REPORT_INVALID: 'báo cáo hiệu chỉnh không hợp lệ; hãy tạo lại bằng công cụ calibration.',
        CALIBRATION_DATA_INSUFFICIENT: 'bộ hiệu chỉnh chưa đủ danh tính, phiên chụp hoặc cặp so sánh theo yêu cầu.',
        CALIBRATION_TARGETS_NOT_MET: 'báo cáo chưa đạt đồng thời mục tiêu FMR và FNMR đã chọn.',
        CALIBRATION_CONFIG_MISMATCH: 'threshold cấu hình không khớp báo cáo hiệu chỉnh.',
        MODEL_MISMATCH: 'báo cáo không được tạo bằng buffalo_l.',
        AGGREGATION_MISMATCH: 'báo cáo không dùng phép so khớp max-over-5x5.',
        INCOMPLETE_GALLERY: 'gallery của nhân viên khác không có đúng 5 mẫu chuẩn để đối chiếu.',
        GALLERY_UNAVAILABLE: 'không đọc được gallery hiện tại.',
        GALLERY_ENROLLMENT_LOCK_UNAVAILABLE: 'không khóa được gallery trong lúc lưu.',
        INVALID_OR_UNREADABLE_EMBEDDING: 'có embedding không hợp lệ trong gallery.',
        INVALID_GALLERY_DIMENSION: 'gallery có embedding không đúng 512 chiều.',
        INVALID_GALLERY_IDENTITY: 'gallery có mã nhân viên không hợp lệ.',
    }[reason] || '');

    const canSaveCurrentBatch = () => duplicateCheckStatus === 'CLEAR'
        || (demoDuplicateBypassAvailable && duplicateCheckStatus === 'CHECK_UNAVAILABLE');

    const renderDuplicateCheck = (check, demoBypassEnabled = false) => {
        duplicateCheckStatus = check?.status || 'CHECK_UNAVAILABLE';
        const demoReasonAllowed = check?.reason === 'THRESHOLD_NOT_CALIBRATED';
        demoDuplicateBypassAvailable = Boolean(
            demoBypassEnabled && duplicateCheckStatus === 'CHECK_UNAVAILABLE' && demoReasonAllowed
        );
        completeButton.disabled = !canSaveCurrentBatch();

        if (duplicateCheckStatus === 'CLEAR') {
            guide.dataset.state = 'ready';
            feedback.textContent = 'Kiểm tra trùng: CLEAR · chưa phát hiện bằng chứng trùng. Có thể lưu 5 mẫu.';
            completeButton.title = feedback.textContent;
            return;
        }

        if (duplicateCheckStatus === 'SUSPECTED_DUPLICATE') {
            const candidateId = Number(check.candidate_id);
            const employeeCode = Number.isInteger(candidateId) && candidateId > 0
                ? 'NV' + String(candidateId).padStart(3, '0')
                : 'nhân viên khác';
            const candidateName = check.candidate_name ? ' · ' + check.candidate_name : '';
            guide.dataset.state = 'fail';
            feedback.textContent = 'Phát hiện khuôn mặt có khả năng trùng với nhân viên '
                + employeeCode + candidateName + '. Vui lòng kiểm tra trước khi đăng ký; lưu đang bị chặn.';
            completeButton.title = feedback.textContent;
            return;
        }

        if (demoDuplicateBypassAvailable) {
            guide.dataset.state = 'warning';
            feedback.textContent = 'DEMO LOCAL đang bật. Có thể gửi yêu cầu lưu sau khi xác nhận rõ rằng kiểm tra trùng chưa khả dụng ('
                + (check.reason || 'chưa hiệu chỉnh') + '). Kết quả vẫn là CHECK_UNAVAILABLE, không phải CLEAR.';
            completeButton.title = feedback.textContent;
            return;
        }

        const detail = duplicateUnavailableReason(check?.reason);
        guide.dataset.state = 'fail';
        feedback.textContent = 'Chưa thể kiểm tra trùng khuôn mặt. '
            + (detail || 'Không đủ điều kiện để kiểm tra trùng an toàn.')
            + ' Các ảnh tạm vẫn được giữ; lưu đang bị chặn cho đến khi hiệu chỉnh hợp lệ.';
        completeButton.title = feedback.textContent;
    };

    const showCompletedReview = (duplicateCheck, demoBypassEnabled = false) => {
        if (cameraWrap) cameraWrap.hidden = true;
        setCamera(false);
        if (cameraEmpty) cameraEmpty.hidden = true;
        captureButton.hidden = true;
        manualFallbackButton.hidden = true;
        terminalLink.hidden = true;
        cancelButton.hidden = false;
        completeButton.hidden = false;
        renderDuplicateCheck(duplicateCheck, demoBypassEnabled);
    };

    const renderStep = () => {
        const step = poses[captured];
        stepLabel.textContent = step
            ? `Bước ${captured + 1}/5 · ${step.label}`
            : 'Đã hoàn tất 5/5 góc';
        [...poseList.children].forEach((item, index) => {
            item.classList.toggle('is-complete', index < captured);
            item.classList.toggle('is-active', index === captured && captured < poses.length);
        });
        thumbnails.forEach((figure, index) => {
            const image = figure.querySelector('img');
            figure.classList.toggle('is-complete', index < captured);
            if (index >= captured) image.removeAttribute('src');
        });
    };

    const showCapturedThumbnail = (index) => {
        const figure = thumbnails[index];
        const image = figure?.querySelector('img');
        if (!image) return;
        image.src = `/?action=face_enrollment_preview&id=${encodeURIComponent(employeeId)}&index=${index}&ts=${Date.now()}`;
        figure.classList.add('is-complete');
    };

    const showCapturedThumbnails = (previous, current, complete = false) => {
        const indexes = enrollmentUi
            ? enrollmentUi.thumbnailIndexesToLoad(previous, current, activeMode, complete)
            : (complete ? Array.from({ length: Math.max(0, Math.min(5, current)) }, (_value, index) => index) : []);
        indexes.forEach(showCapturedThumbnail);
    };

    const scheduleCameraRefresh = (delay) => {
        window.clearTimeout(frameTimer);
        frameTimer = cameraEnabled ? window.setTimeout(refreshCameraFrame, delay) : null;
    };

    const explainCameraError = (message) => {
        camera.hidden = true;
        cameraEmpty.hidden = false;
        cameraEmpty.textContent = message || 'Camera clone không phản hồi. Kiểm tra Camera Relay cổng 5100, quyền webcam và ứng dụng khác đang dùng camera.';
        if (cameraRetryButton) cameraRetryButton.hidden = false;
        cameraRetryDelay = Math.min(Math.max(cameraRetryDelay * 2, 1500), 8000);
        scheduleCameraRefresh(cameraRetryDelay);
    };

    const refreshCameraFrame = async () => {
        if (!cameraEnabled || cameraFetchBusy) return;
        cameraFetchBusy = true;
        try {
            const response = await fetch(`/?action=face_camera_frame&ts=${Date.now()}`, {
                credentials: 'same-origin',
                cache: 'no-store',
                headers: { Accept: 'image/jpeg, application/json' },
            });
            if (!cameraEnabled) return;
            if (!response.ok) {
                let message = `Camera Relay trả HTTP ${response.status}.`;
                try {
                    const payload = await response.json();
                    if (payload.message) message = payload.message;
                } catch { /* Keep the HTTP status as the diagnostic. */ }
                throw new Error(message);
            }
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (contentType.includes('text/html')) {
                throw new Error('Phiên Admin đã hết hạn hoặc chưa đăng nhập; hãy đăng nhập lại rồi thử kết nối camera.');
            }
            if (!contentType.includes('image/jpeg')) {
                throw new Error('Camera Relay trả Content-Type không hợp lệ: ' + (contentType || 'không có') + '.');
            }
            const blob = await response.blob();
            if (!blob.size) throw new Error('Camera Relay trả frame rỗng.');
            const nextUrl = URL.createObjectURL(blob);
            const previousUrl = cameraObjectUrl;
            camera.onload = () => {
                if (previousUrl) URL.revokeObjectURL(previousUrl);
                cameraObjectUrl = nextUrl;
                if (!cameraEnabled) {
                    URL.revokeObjectURL(nextUrl);
                    cameraObjectUrl = null;
                    return;
                }
                camera.hidden = false;
                cameraEmpty.hidden = true;
                if (cameraRetryButton) cameraRetryButton.hidden = true;
                cameraRetryDelay = 750;
                scheduleCameraRefresh(250);
            };
            camera.onerror = () => {
                URL.revokeObjectURL(nextUrl);
                if (!cameraEnabled) return;
                if (cameraObjectUrl === nextUrl) cameraObjectUrl = null;
                explainCameraError('Frame nhận được nhưng trình duyệt không giải mã được ảnh JPEG. Hãy thử kết nối lại.');
            };
            camera.src = nextUrl;
        } catch (error) {
            if (!cameraEnabled) return;
            explainCameraError(error instanceof Error ? error.message : 'Không thể đọc frame từ Camera Relay.');
        } finally {
            cameraFetchBusy = false;
        }
    };

    const setCamera = (enabled) => {
        cameraEnabled = Boolean(enabled);
        window.clearTimeout(frameTimer);
        frameTimer = null;
        if (!cameraEnabled) {
            camera.hidden = true;
            cameraEmpty.hidden = false;
            if (cameraRetryButton) cameraRetryButton.hidden = true;
            camera.removeAttribute('src');
            if (cameraObjectUrl) URL.revokeObjectURL(cameraObjectUrl);
            cameraObjectUrl = null;
            return;
        }
        camera.hidden = true;
        cameraEmpty.hidden = false;
        cameraEmpty.textContent = 'Đang kết nối tới camera clone…';
        if (cameraRetryButton) cameraRetryButton.hidden = true;
        cameraRetryDelay = 750;
        void refreshCameraFrame();
    };

    if (cameraRetryButton) {
        cameraRetryButton.addEventListener('click', () => {
            if (!cameraEnabled) return;
            window.clearTimeout(frameTimer);
            cameraRetryDelay = 750;
            void refreshCameraFrame();
        });
    }
    const inspectPose = async () => {
        if (!running || busy) return;
        busy = true;
        try {
            const { response, payload } = await post('face_enrollment_pose');
            if (!response.ok || !payload.success) {
                guide.dataset.state = 'fail';
                const stable = Number(payload.stable_frame_count || 0);
                const required = Number(payload.stable_frames_required || (activeMode === 'AUTO' ? 5 : 8));
                const detected = poseName(payload.current_pose);
                const quality = payload.quality_ok === false ? 'Quality: FAIL' : 'Quality: kiểm tra';
                feedback.textContent = `${payload.state || 'Chưa sẵn sàng'} · pose cần ${poses[captured]?.label || '—'} · phát hiện ${detected} · ${quality} · ${payload.reason || payload.message || 'Không đọc được trạng thái AI1.'}`;
                return;
            }
            const newCaptured = Number(payload.captured ?? captured);
            if (newCaptured !== captured) {
                const previous = captured;
                captured = newCaptured;
                renderStep();
                showCapturedThumbnails(previous, newCaptured, false);
            }

            if (payload.state === 'MANUAL_FALLBACK') {
                stopPosePolling();
                guide.dataset.state = 'fail';
                captureButton.hidden = true;
                manualFallbackButton.hidden = false;
                completeButton.hidden = true;
                feedback.textContent = `${payload.reason || 'AUTO tạm dừng.'} Bạn có thể tiếp tục bằng MANUAL.`;
                return;
            }

            if (payload.complete || payload.state === 'AWAITING_CONFIRMATION' || captured >= poses.length) {
                // AUTO samples are copied from the AI worker into the PHP session
                // only after all five have passed validation. Reload every indexed
                // image now that hydrateAutoSamples() has completed.
                showCapturedThumbnails(captured, captured, true);
                stopPosePolling();
                guide.dataset.state = 'ready';
                showCompletedReview(payload.duplicate_check, payload.demo_duplicate_bypass_enabled);
                return;
            }

            if (payload.auto_captured) {
                guide.dataset.state = 'ready';
                feedback.textContent = `${payload.instruction || 'Đã tự động chụp.'} Bước ${captured + 1}/5 · ${poses[captured].label}`;
                return;
            }

            const stable = Number(payload.stable_frame_count || 0);
            const required = Number(payload.stable_frames_required || (activeMode === 'AUTO' ? 5 : 8));
            const instruction = payload.instruction || 'Đang kiểm tra hướng khuôn mặt.';
            const expected = poses[captured]?.label || 'Hoàn tất 5 góc';
            const detected = poseName(payload.current_pose);
            const quality = activeMode === 'MANUAL'
                ? (payload.ready ? 'Quality: GOOD' : 'Quality: chưa đạt')
                : (Number.isFinite(Number(payload.inference_fps))
                    ? `AI1 AUTO · ${Number(payload.inference_fps).toFixed(1)} FPS` : 'AI1 AUTO');
            guide.dataset.state = payload.ready ? 'ready' : 'adjust';
            if (activeMode === 'MANUAL') {
                captureButton.hidden = !(payload.ready && stable >= required);
                feedback.textContent = `${payload.ready ? 'Sẵn sàng chụp' : 'Chưa sẵn sàng'} · cần ${expected} · phát hiện ${detected} · ${quality} · ${instruction} · ổn định ${stable}/${required}`;
            } else {
                captureButton.hidden = true;
                feedback.textContent = `${expected} · ${quality} · ${instruction || 'Đang thu mẫu tự động.'} · mẫu ${captured}/5`;
            }
        } catch (error) {
            guide.dataset.state = 'fail';
            feedback.textContent = `Chưa sẵn sàng · ${error.message}`;
        } finally {
            busy = false;
        }
    };

    const startPosePolling = (mode) => {
        stopPosePolling();
        activeMode = mode;
        running = true;
        poseTimer = window.setInterval(() => { void inspectPose(); }, mode === 'AUTO' ? 350 : 150);
        void inspectPose();
    };

    const beginEnrollment = async (mode, terminalWindow = null) => {
        activeMode = mode;
        const deviceId = root.dataset.deviceId || deviceSelect?.value || '';
        const { response, payload } = await post('face_enrollment_start', {
            mode,
            device_id: deviceId,
        });
        if (!response.ok || !payload.success) throw new Error(payload.message || 'Không thể bắt đầu đăng ký.');
        enrollmentSessionOpen = true;
        terminalLink.href = `/?action=man-hinh-cham-cong&device_id=${encodeURIComponent(deviceId)}`;
        terminalLink.hidden = false;
        if (terminalWindow && !terminalWindow.closed) {
            terminalWindow.location = terminalLink.href;
        }
        captured = 0;
        duplicateCheckStatus = null;
        if (cameraWrap) cameraWrap.hidden = false;
        renderStep();
        guide.dataset.state = 'adjust';
        if (!root.open) root.showModal();
        result.hidden = true;
        setCamera(true);
        cancelButton.hidden = false;
        captureButton.hidden = true;
        manualFallbackButton.hidden = true;
        completeButton.hidden = true;
        completeButton.disabled = true;
        feedback.textContent = mode === 'AUTO'
            ? 'Màn hình chấm công sẽ hiển thị phiên này. AI1 tự thu năm hướng; không cần nhấn phím.'
            : 'Chọn đúng từng hướng. Khi đủ quality và ổn định 8 frame, nhấn “Chụp pose hiện tại”.';
        startPosePolling(mode);
    };

    startButton.addEventListener('click', async () => {
        if (sampleCount > 0 && !window.confirm('Mẫu khuôn mặt cũ sẽ được giữ nguyên cho đến khi đủ 5 mẫu mới và lưu thành công. Bắt đầu đăng ký lại?')) {
            return;
        }
        startButton.disabled = true;
        startRequestPending = true;
        if (dialogCloseButton) dialogCloseButton.disabled = true;
        const selectedMode = modeSelect?.value || 'AUTO';
        if (!root.open) root.showModal();
        const terminalWindow = window.open('about:blank', `attendance-terminal-${root.dataset.deviceId || 'device'}`);
        try {
            showResult('Đang kết nối Camera Relay và kiểm tra frame đầu tiên. Lần mở camera đầu có thể mất vài giây.', 'info');
            await beginEnrollment(selectedMode, terminalWindow);
        } catch (error) {
            if (terminalWindow && !terminalWindow.closed) terminalWindow.close();
            if (root.open) root.close();
            setCamera(false);
            showResult(error.message, 'error');
        } finally {
            startRequestPending = false;
            if (dialogCloseButton) dialogCloseButton.disabled = false;
            startButton.disabled = false;
        }
    });

    captureButton.addEventListener('click', async () => {
        if (activeMode !== 'MANUAL' || busy || !running) return;
        captureButton.disabled = true;
        try {
            const { response, payload } = await post('face_enrollment_capture');
            if (!response.ok || !payload.success) throw new Error(payload.reason || payload.message || 'Không thể chụp pose.');
            const previous = captured;
            captured = Number(payload.captured ?? captured);
            renderStep();
            showCapturedThumbnails(previous, captured, Boolean(payload.complete));
            captureButton.hidden = true;
            if (payload.complete || captured >= poses.length) {
                stopPosePolling();
                showCompletedReview(payload.duplicate_check, payload.demo_duplicate_bypass_enabled);
            } else {
                feedback.textContent = `Đã chụp ${captured}/5 · Pose tiếp theo: ${poses[captured].label}`;
            }
        } catch (error) {
            feedback.textContent = error.message;
        } finally {
            captureButton.disabled = false;
        }
    });

    manualFallbackButton.addEventListener('click', async () => {
        manualFallbackButton.disabled = true;
        try {
            await cancelOpenEnrollmentSession();
            modeSelect.value = 'MANUAL';
            await beginEnrollment('MANUAL');
        } catch (error) {
            showResult(error.message, 'error');
        } finally {
            manualFallbackButton.disabled = false;
        }
    });

    completeButton.addEventListener('click', async () => {
        if (completeBusy || completeButton.disabled || completeButton.hidden) return;
        completeBusy = true;
        const confirmDemoUnverified = demoDuplicateBypassAvailable;
        if (confirmDemoUnverified && !window.confirm(
            'Chỉ lưu trong DEMO LOCAL: hệ thống chưa hiệu chỉnh được ngưỡng chống trùng nên sẽ KHÔNG kiểm tra khuôn mặt trùng. '
            + 'Kết quả vẫn là CHECK_UNAVAILABLE. Bạn xác nhận lưu 5 mẫu sinh trắc học cho nhân viên này?'
        )) {
            completeBusy = false;
            return;
        }
        completeButton.disabled = true;
        try {
            const { response, payload } = await post('face_enrollment_complete', confirmDemoUnverified
                ? { confirm_demo_unverified: '1' }
                : {});
            if (!response.ok || !payload.success) {
                if (payload.duplicate_check) {
                    renderDuplicateCheck(
                        payload.duplicate_check, payload.demo_duplicate_bypass_enabled
                    );
                }
                const error = new Error(payload.message || 'Không thể lưu batch.');
                error.duplicateCheck = payload.duplicate_check;
                error.demoDuplicateBypassEnabled = payload.demo_duplicate_bypass_enabled;
                throw error;
            }
            enrollmentSessionOpen = false;
            showResult(payload.demo_duplicate_check_skipped
                ? payload.message
                : (payload.gallery_updated
                ? 'Đã lưu 5 mẫu khuôn mặt và làm mới gallery AI.'
                : 'Đã lưu 5 mẫu, nhưng gallery AI1 chưa đồng bộ. Nhận diện sẽ tạm dừng cho đến khi đồng bộ thành công.'),
                payload.demo_duplicate_check_skipped || !payload.gallery_updated ? 'warning' : 'success');
            stopPosePolling();
            setCamera(false);
            if (root.open) root.close();
            setTimeout(() => window.location.reload(), 900);
        } catch (error) {
            if (error.duplicateCheck) {
                renderDuplicateCheck(error.duplicateCheck, error.demoDuplicateBypassEnabled);
            } else {
                completeButton.disabled = !canSaveCurrentBatch();
            }
            showResult(error.message, 'error');
        } finally {
            completeBusy = false;
        }
    });

    if (dialogCloseButton) {
        dialogCloseButton.addEventListener('click', () => cancelButton.click());
    }
    root.addEventListener('cancel', (event) => {
        event.preventDefault();
        if (enrollmentSessionOpen) {
            cancelButton.click();
        } else if (startRequestPending) {
            return;
        } else {
            stopPosePolling();
            setCamera(false);
            root.close();
        }
    });
    root.addEventListener('close', () => {
        stopPosePolling();
        setCamera(false);
    });

    cancelButton.addEventListener('click', async () => {
        stopPosePolling();
        try {
            await cancelOpenEnrollmentSession({ discardCompleted: true });
        } catch (error) {
            showResult(`${error.message} Hãy thử hủy lại; camera có thể vẫn đang được phiên giữ.`, 'error');
            return;
        }
        setCamera(false);
        if (root.open) root.close();
        guide.dataset.state = 'adjust';
        thumbnails.forEach((figure) => figure.querySelector('img')?.removeAttribute('src'));
        thumbnails.forEach((figure) => figure.classList.remove('is-complete'));
        showResult('Đã hủy phiên. Chưa có mẫu nào được lưu.', 'info');
    });

    if (deleteButton) {
        deleteButton.addEventListener('click', async () => {
            if (!window.confirm('Xóa toàn bộ mẫu khuôn mặt của nhân viên này? Hồ sơ, tài khoản và lịch sử chấm công sẽ được giữ nguyên.')) return;
            deleteButton.disabled = true;
            try {
                const { response, payload } = await post('face_registration_delete');
                if (!response.ok || !payload.success) throw new Error(payload.message || 'Không thể xóa đăng ký.');
                showResult('Đã xóa toàn bộ mẫu khuôn mặt.', 'success');
                setTimeout(() => window.location.reload(), 700);
            } catch (error) {
                deleteButton.disabled = false;
                showResult(error.message, 'error');
            }
        });
    }

    const dialog = document.querySelector('[data-face-lightbox]');
    const dialogImage = dialog.querySelector('[data-face-lightbox-image]');
    const dialogTitle = dialog.querySelector('[data-face-lightbox-title]');
    section.querySelectorAll('[data-face-preview]').forEach((button) => {
        button.addEventListener('click', () => {
            dialogImage.src = button.dataset.facePreview;
            dialogTitle.textContent = button.getAttribute('aria-label') || 'Ảnh mẫu khuôn mặt';
            dialog.showModal();
        });
    });
    dialog.querySelector('[data-face-lightbox-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
        dialogImage.removeAttribute('src');
    });

    const restorePendingEnrollment = async () => {
        try {
            const { response, payload } = await post('face_enrollment_pose');
            if (!response.ok || !payload.success) return;
            const mode = payload.mode === 'AUTO' ? 'AUTO' : 'MANUAL';
            const restoredCount = Math.max(0, Math.min(poses.length, Number(payload.captured || 0)));
            if (payload.state === 'IDLE' || (restoredCount === 0 && payload.state !== 'ENROLLING')) return;

            activeMode = mode;
            captured = restoredCount;
            enrollmentSessionOpen = true;
            if (!root.open) root.showModal();
            result.hidden = true;
            if (cameraWrap) cameraWrap.hidden = false;
            cancelButton.hidden = false;
            captureButton.hidden = true;
            manualFallbackButton.hidden = true;
            terminalLink.href = `/?action=man-hinh-cham-cong&device_id=${encodeURIComponent(root.dataset.deviceId || deviceSelect?.value || '')}`;
            terminalLink.hidden = false;
            renderStep();
            showCapturedThumbnails(0, captured, true);

            if (payload.complete || payload.state === 'AWAITING_CONFIRMATION' || captured >= poses.length) {
                stopPosePolling();
                guide.dataset.state = 'ready';
                showCompletedReview(payload.duplicate_check, payload.demo_duplicate_bypass_enabled);
                return;
            }

            guide.dataset.state = 'adjust';
            feedback.textContent = `Đã khôi phục phiên ${mode} · ${captured}/5 mẫu. Có thể tiếp tục mà không mất ảnh đã chụp.`;
            setCamera(true);
            startPosePolling(mode);
        } catch (error) {
            showResult(`Không thể khôi phục phiên enrollment: ${error.message}`, 'error');
        }
    };
    void restorePendingEnrollment();
})();
