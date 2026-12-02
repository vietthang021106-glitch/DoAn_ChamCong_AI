'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relative) => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

test('shift page separates assignment and shift management without duplicate tabs', () => {
    const view = read('View/shifts.php');
    const header = read('View/layout/header.php');
    assert.equal(view.includes('workspace-tabs'), false);
    assert.equal(view.includes('Phân ca nhân viên | Ca làm việc'), false);
    assert.ok(view.includes("$shiftTab === 'assignments'"));
    assert.ok(view.includes("$shiftTab === 'shifts'"));
    assert.ok(view.includes('<h1 class="shift-page-title">'));
    for (const route of ['action=assign_shift', 'action=bulk_assign_shift', 'action=copy_week_shifts',
        'action=unassign_shift', 'action=create_shift', 'action=update_shift', 'action=delete_shift']) {
        assert.ok(view.includes(route), route);
    }
    assert.ok(header.includes('href="/?action=shifts&amp;tab=shifts"'));
    assert.ok(header.includes('href="/?action=shifts&amp;tab=assignments"'));
});

test('admin topbar keeps one role label and no secondary page title', () => {
    const header = read('View/layout/header.php');
    assert.equal(header.includes('topbar-breadcrumb'), false);
    assert.equal(header.includes('topbar-page-title'), false);
    assert.equal(header.includes('topbar-heading'), false);
    assert.ok(header.includes('<span class="account-role">Quản trị viên</span>'));
    assert.ok(header.includes('action=logout'));
});
