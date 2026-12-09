        let autoRefreshPaused = false;
        let logsRefreshInterval;
        
        function showActivity(text) {
            const bar = document.getElementById('top-status-bar');
            const spinner = document.getElementById('status-spinner');
            const textEl = document.getElementById('status-text');
            bar.className = 'status-bar';
            spinner.style.display = 'block';
            textEl.textContent = text;
        }
        
        function showResult(text, isSuccess) {
            const bar = document.getElementById('top-status-bar');
            const spinner = document.getElementById('status-spinner');
            const textEl = document.getElementById('status-text');
            bar.className = 'status-bar ' + (isSuccess ? 'success' : 'error');
            spinner.style.display = 'none';
            textEl.textContent = text;
        }
        
        // What the "Last known port" box says. A port that answers always wins; otherwise the
        // boot state explains why there is none. A failed run shows "Not found" even when a port
        // is stored, because that port is old (Fixes #62). A known port that stopped answering
        // after a run that worked keeps its number.
        function lastKnownPortText(data) {
            if (data.currentPort > 0) {
                return String(data.currentPort);
            }
            if (data.portState === 'discovering') {
                return 'Discovery in progress';
            }
            if (data.portState === 'failed') {
                return 'Not found';
            }
            if (data.lastKnownPort > 0) {
                return data.lastKnownPort + ' (not responding)';
            }
            return 'Not discovered yet';
        }
        
        // What the "Last Boot Status" line says. It describes how the last boot run ended, not what
        // is true now: the target port can come up after a run gave up, or be fixed by hand. So when
        // the run reported a failure but the target port answers, say so next to it. Not done when
        // port switching is off, because the target port is not the goal then.
        function lastStatusText(data) {
            const status = data.lastStatus || '';
            const portSwitching = data.switchPortEnabled !== false;
            if (portSwitching && data.adb5555Available && /^Failed/.test(status)) {
                return status + ' (but port ' + data.targetPort + ' is available now)';
            }
            return status;
        }
        
        function refreshStatus() {
            fetch('/api/status')
                .then(r => r.json())
                .then(data => {
                    const switchPortEnabled = data.switchPortEnabled !== false;
                    
                    document.getElementById('pairing-status').innerHTML = data.isPaired ? 
                        '<span class="status good">✓ Paired</span>' : 
                        '<span class="status bad">✗ Not paired</span>';
                    if (!switchPortEnabled) {
                        document.getElementById('port-status').innerHTML =
                            '<span class="status">Not used (port switching is off)</span>';
                    } else {
                        document.getElementById('port-status').innerHTML = data.adb5555Available ? 
                            '<span class="status good">✓ Available</span>' : 
                            '<span class="status bad">✗ Not available</span>';
                    }
                    document.getElementById('last-status').textContent = lastStatusText(data);
                    document.getElementById('current-port').textContent = lastKnownPortText(data);
                    
                    const portInput = document.getElementById('target-port-input');
                    if (document.activeElement !== portInput) {
                        portInput.value = data.targetPort;
                    }
                    
                    if (data.isPaired) {
                        document.getElementById('pairing-card').style.display = 'none';
                        document.getElementById('paired-card').style.display = 'block';
                    } else {
                        document.getElementById('pairing-card').style.display = 'block';
                        document.getElementById('paired-card').style.display = 'none';
                    }
                    
                    // Only shown once paired, when the app does not hold the permission. With the
                    // permission, or before pairing, nothing about it is shown.
                    if (data.isPaired && data.secureSettingsGranted === false) {
                        document.getElementById('secure-settings-card').style.display = 'block';
                        document.getElementById('wireless-debugging-status').innerHTML = data.wirelessDebuggingOn ?
                            '<span class="status good">On</span>' :
                            '<span class="status bad">Off</span>';
                    } else {
                        document.getElementById('secure-settings-card').style.display = 'none';
                    }
                    
                    if (data.adb5555Available || !switchPortEnabled) {
                        document.getElementById('switch-card').style.display = 'none';
                    } else {
                        document.getElementById('switch-card').style.display = 'block';
                    }
                    
                    document.getElementById('switch-port-status').innerHTML = switchPortEnabled ?
                        '<span class="status good">On</span>' :
                        '<span class="status">Off</span>';
                    document.getElementById('switch-port-off-btn').style.display = switchPortEnabled ? 'inline-block' : 'none';
                    document.getElementById('switch-port-on-btn').style.display = switchPortEnabled ? 'none' : 'inline-block';
                    
                    const saveSwitchBtn = document.getElementById('save-switch-button');
                    saveSwitchBtn.disabled = !switchPortEnabled;
                    saveSwitchBtn.style.opacity = switchPortEnabled ? '' : '0.5';
                    saveSwitchBtn.style.cursor = switchPortEnabled ? '' : 'not-allowed';
                    document.getElementById('port-switch-off-note').style.display = switchPortEnabled ? 'none' : 'block';
                });
        }
        
        function saveTargetPort() {
            const port = document.getElementById('target-port-input').value;
            
            showActivity('Saving target port...');
            
            fetch('/api/port', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                body: 'port=' + port
            })
            .then(r => r.json())
            .then(data => {
                if (data.success) {
                    showResult(data.message, true);
                    refreshStatus();
                } else {
                    showResult(data.error || 'Failed to update port', false);
                }
            })
            .catch(e => {
                showResult('Error: ' + e.message, false);
            });
        }
        
        function saveAndSwitchPort() {
            const port = document.getElementById('target-port-input').value;
            
            showActivity('Saving port and switching...');
            
            fetch('/api/port', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                body: 'port=' + port
            })
            .then(r => r.json())
            .then(data => {
                if (data.success) {
                    return fetch('/api/switch', {method: 'POST'});
                } else {
                    throw new Error(data.error || 'Failed to update port');
                }
            })
            .then(r => r.json())
            .then(data => {
                if (data.success === false) {
                    showResult('Port saved. ' + data.message, true);
                    refreshStatus();
                    return;
                }
                showResult('Port saved and switch initiated! Check logs below.', true);
                refreshStatus();
                refreshLogs();
            })
            .catch(e => {
                showResult('Error: ' + e.message, false);
            });
        }
        
        function toggleSwitchPort(enable) {
            showActivity('Updating port switching setting...');
            
            fetch('/api/switchport', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                body: 'enabled=' + enable
            })
            .then(r => r.json())
            .then(data => {
                if (data.success) {
                    const detail = data.switchPortEnabled ?
                        'The port switch will run on the next boot.' :
                        'Only Wireless Debugging will be enabled on the next boot.';
                    showResult(data.message + '. ' + detail, true);
                    refreshStatus();
                } else {
                    showResult(data.error || 'Failed to update setting', false);
                }
            })
            .catch(e => {
                showResult('Error: ' + e.message, false);
            });
        }
        
        function toggleWebServer(enable) {
            if (!enable && !confirm('Are you sure you want to disable the web server? Once disabled, you will need to restart the app or use another method to access configuration settings.')) {
                return;
            }
            
            showActivity('Updating web server setting...');
            
            fetch('/api/webserver', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                body: 'enabled=' + enable
            })
            .then(r => r.json())
            .then(data => {
                if (data.success) {
                    showResult(data.message, true);
                } else {
                    showResult(data.error || 'Failed to update setting', false);
                }
            })
            .catch(e => {
                showResult('Web server setting updated. If disabled, connection will close shortly.', true);
            });
        }
        
        function refreshLogs() {
            fetch('/api/logs')
                .then(r => r.json())
                .then(data => {
                    const container = document.getElementById('logs-container');
                    const wasScrolledToBottom = container.scrollHeight - container.clientHeight <= container.scrollTop + 1;
                    container.textContent = data.logs || 'No logs available';
                    if (wasScrolledToBottom) {
                        container.scrollTop = container.scrollHeight;
                    }
                })
                .catch(e => {
                    document.getElementById('logs-container').textContent = 'Error loading logs: ' + e.message;
                });
        }
        
        function copyLogs() {
            const logs = document.getElementById('logs-container').textContent;
            
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(logs).then(() => {
                    const btn = event.target;
                    const originalText = btn.textContent;
                    btn.textContent = '✓ Copied!';
                    setTimeout(() => { btn.textContent = originalText; }, 2000);
                }).catch(e => {
                    copyLogsViaTextarea(logs, event.target);
                });
            } else {
                copyLogsViaTextarea(logs, event.target);
            }
        }
        
        function copyLogsViaTextarea(text, btn) {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            
            const originalText = btn.textContent;
            btn.textContent = '✓ Copied!';
            setTimeout(() => { btn.textContent = originalText; }, 2000);
        }
        
        function resetPairing() {
            if (confirm('Are you sure you want to reset pairing? You will need to pair again.')) {
                showActivity('Resetting pairing credentials...');
                fetch('/api/reset', {
                    method: 'POST'
                })
                .then(r => r.json())
                .then(data => {
                    if (data.success) {
                        showResult(data.message, true);
                        setTimeout(refreshStatus, 3000);
                    } else {
                        showResult('Reset failed: ' + (data.error || 'Unknown error'), false);
                    }
                })
                .catch(e => {
                    showResult('Error: ' + e.message, false);
                });
            }
        }
        
        function pairDevice() {
            const port = document.getElementById('pair-port').value;
            const code = document.getElementById('pair-code').value;
            
            showActivity('Pairing device and requesting self-grant permissions...');
            
            fetch('/api/pair', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                body: 'port=' + port + '&code=' + code
            })
            .then(r => r.json())
            .then(data => {
                if (data.success) {
                    showResult(data.message, true);
                    setTimeout(refreshStatus, 2000);
                } else {
                    showResult(data.error || 'Pairing failed', false);
                }
            })
            .catch(e => {
                showResult('Error: ' + e.message, false);
            });
        }
        
        // Asks the app for the Secure Settings permission again and shows what really happened.
        // The request waits for the result, which can take a while if the port has to be found.
        function retrySecureSettingsPermission() {
            const button = document.getElementById('secure-settings-retry-button');
            
            button.disabled = true;
            showActivity('Requesting the Secure Settings permission...');
            
            fetch('/api/permission', {method: 'POST'})
                .then(r => r.json())
                .then(data => {
                    if (data.success) {
                        showResult(data.message, true);
                    } else {
                        showResult(data.message || data.error || 'The permission request failed', false);
                    }
                    refreshStatus();
                    refreshLogs();
                })
                .catch(e => {
                    showResult('The request did not finish (' + e.message + '). Check the status again in a moment.', false);
                })
                .finally(() => {
                    button.disabled = false;
                });
        }
        
        function switchPort() {
            showActivity('Switching ADB target port...');
            
            fetch('/api/switch', {method: 'POST'})
                .then(r => r.json())
                .then(data => {
                    if (data.success === false) {
                        showResult(data.message, false);
                    } else {
                        showResult(data.message || 'Port switch initiated successfully!', true);
                    }
                    setTimeout(() => {
                        refreshStatus();
                        refreshLogs();
                    }, 5000);
                })
                .catch(e => {
                    showResult('Switch failed: ' + e.message, false);
                });
        }
        
        function runTest() {
            showActivity('Running boot configuration test...');
            
            fetch('/api/test', {method: 'POST'})
                .then(r => r.json())
                .then(data => {
                    showResult(data.message || 'Test sequence started successfully!', true);
                    setTimeout(refreshLogs, 3000);
                })
                .catch(e => {
                    showResult('Test failed: ' + e.message, false);
                });
        }
        
        // ---- Custom boot commands ----
        let customCmds = [];
        let customCmdLastResult = {};

        function escapeHtml(s) {
            return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        }

        function renderCustomCmds() {
            const list = document.getElementById('custom-cmds-list');
            if (!customCmds.length) {
                list.innerHTML = '<div class="info">No commands yet. Add one below.</div>';
            } else {
                list.innerHTML = customCmds.map((cmd, i) => {
                    const res = customCmdLastResult[cmd.id];
                    const badge = res
                        ? (res.success ? '<span class="status good">✓ last run OK</span>'
                                       : '<span class="status bad">✗ last run failed</span>')
                        : '';
                    const resOut = res && res.output ? '<div class="info">' + escapeHtml(res.output) + '</div>' : '';
                    return '<div class="status-row" style="align-items:center;gap:6px;flex-wrap:wrap">' +
                        '<input type="checkbox" ' + (cmd.enabled ? 'checked' : '') +
                            ' onchange="customCmds[' + i + '].enabled=this.checked" title="Enabled">' +
                        '<span style="min-width:24px">' + (i + 1) + '.</span>' +
                        '<input type="text" style="flex:1;min-width:200px" value="' + escapeHtml(cmd.text) + '"' +
                            ' onchange="customCmds[' + i + '].text=this.value" placeholder="adb shell ...">' +
                        '<button class="secondary" style="padding:4px 8px" title="Move up"' +
                            ' onclick="moveCustomCmd(' + i + ',-1)"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
                        '<button class="secondary" style="padding:4px 8px" title="Move down"' +
                            ' onclick="moveCustomCmd(' + i + ',1)"' + (i === customCmds.length - 1 ? ' disabled' : '') + '>↓</button>' +
                        '<button class="secondary" style="padding:4px 8px" title="Run this command now"' +
                            ' onclick="runOneCustomCmd(' + i + ',this)">▶</button>' +
                        '<button class="danger" style="padding:4px 8px" title="Delete"' +
                            ' onclick="deleteCustomCmd(' + i + ')">🗑</button>' +
                        badge + resOut +
                        '</div>';
                }).join('');
            }
        }

        function loadCustomCmds() {
            fetch('/api/customcmds')
                .then(r => r.json())
                .then(data => {
                    customCmds = data.commands || [];
                    customCmdLastResult = {};
                    (data.lastResult || []).forEach(res => { customCmdLastResult[res.id] = res; });
                    renderCustomCmds();
                })
                .catch(e => {
                    document.getElementById('custom-cmds-list').innerHTML =
                        '<div class="info">Error loading commands: ' + escapeHtml(e.message) + '</div>';
                });
        }

        function addCustomCmd() {
            customCmds.push({
                id: 'c' + Date.now() + Math.floor(Math.random() * 1000),
                text: '',
                enabled: true
            });
            renderCustomCmds();
        }

        function deleteCustomCmd(i) {
            customCmds.splice(i, 1);
            renderCustomCmds();
        }

        function moveCustomCmd(i, delta) {
            const j = i + delta;
            if (j < 0 || j >= customCmds.length) return;
            const tmp = customCmds[i];
            customCmds[i] = customCmds[j];
            customCmds[j] = tmp;
            renderCustomCmds();
        }

        function saveCustomCmds() {
            const payload = customCmds.filter(c => c.text.trim() !== '');
            showActivity('Saving custom commands...');
            fetch('/api/customcmds', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                body: 'commands=' + encodeURIComponent(JSON.stringify(payload))
            })
            .then(r => r.json())
            .then(data => {
                if (data.success) {
                    showResult(data.message, true);
                    loadCustomCmds();
                } else {
                    showResult(data.error || data.message || 'Save failed', false);
                }
            })
            .catch(e => showResult('Error: ' + e.message, false));
        }

        function showCustomCmdResults(message, results) {
            const box = document.getElementById('custom-cmds-result');
            customCmdLastResult = {};
            (results || []).forEach(res => { customCmdLastResult[res.id] = res; });
            box.style.display = 'block';
            box.innerHTML = '<strong>' + escapeHtml(message) + '</strong>' +
                (results || []).map(res =>
                    '<div>' + (res.success ? '✓' : '✗') + ' <code>' + escapeHtml(res.command) + '</code>' +
                    (res.output ? ' — ' + escapeHtml(res.output) : '') + '</div>').join('');
            renderCustomCmds();
        }

        function runAllCustomCmds() {
            const btn = document.getElementById('run-all-cmds-btn');
            btn.disabled = true;
            showActivity('Running all custom commands...');
            fetch('/api/customcmds/run', {method: 'POST'})
                .then(r => r.json())
                .then(data => {
                    showResult(data.message || (data.success === false ? 'Run failed' : 'Done'), data.success !== false);
                    showCustomCmdResults(data.message || '', data.results || []);
                })
                .catch(e => showResult('Error: ' + e.message, false))
                .finally(() => { btn.disabled = false; });
        }

        function runOneCustomCmd(i, btn) {
            const cmd = customCmds[i];
            if (!cmd || !cmd.text.trim()) return;
            btn.disabled = true;
            showActivity('Running command...');
            fetch('/api/customcmds/runone', {
                method: 'POST',
                headers: {'Content-Type': 'application/x-www-form-urlencoded'},
                body: 'command=' + encodeURIComponent(cmd.text)
            })
            .then(r => r.json())
            .then(data => {
                if (data.success && data.result) {
                    showResult(data.result.success ? 'Command OK' : 'Command failed', data.result.success);
                    showCustomCmdResults('Last single-command run:', [{
                        id: cmd.id, command: cmd.text,
                        success: data.result.success, output: data.result.output
                    }]);
                } else {
                    showResult(data.message || data.error || 'Run failed', false);
                }
            })
            .catch(e => showResult('Error: ' + e.message, false))
            .finally(() => { btn.disabled = false; });
        }
        
        document.addEventListener('DOMContentLoaded', function() {
            const logsContainer = document.getElementById('logs-container');
            const pausedIndicator = document.getElementById('paused-indicator');
            
            logsContainer.addEventListener('mousedown', function() {
                autoRefreshPaused = true;
                pausedIndicator.style.display = 'inline';
                clearInterval(logsRefreshInterval);
            });
            
            document.addEventListener('mouseup', function() {
                setTimeout(() => {
                    if (window.getSelection().toString().length === 0) {
                        autoRefreshPaused = false;
                        pausedIndicator.style.display = 'none';
                        startLogsAutoRefresh();
                    }
                }, 100);
            });
        });
        
        function startLogsAutoRefresh() {
            if (!autoRefreshPaused) {
                logsRefreshInterval = setInterval(() => {
                    if (!autoRefreshPaused) {
                        refreshLogs();
                    }
                }, 3000);
            }
        }
        
        refreshStatus();
        refreshLogs();
        loadCustomCmds();
        
        setInterval(refreshStatus, 5000);
        startLogsAutoRefresh();
    