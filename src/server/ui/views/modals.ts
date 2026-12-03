export const MODALS = `
    <div class="modal hide" id="edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-title">
      <div class="modal-card wide">
        <div class="modal-head"><span id="edit-title">新建模板</span></div>
        <div class="modal-body">
          <div class="form modal-form">
            <label class="field"><span>名称</span><input type="text" id="edit-name"/></label>
            <label class="field"><span>类型</span>
              <select id="edit-core"></select>
            </label>
            <label class="field hide" id="version-field"><span>版本</span>
              <select id="edit-version"></select>
            </label>
            <label class="field full"><span>内容</span><textarea id="edit-content" class="tall" placeholder="{ }"></textarea></label>
            <div class="field-error full" id="edit-validate"></div>
            <div class="full"><button class="btn" id="edit-format">格式化</button>
            <button class="btn" id="edit-import">导入文件</button>
            <input type="file" id="edit-file" class="hide" accept=".txt,.yaml,.yml,.json"/></div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" id="edit-cancel">取消</button>
          <button class="btn primary" id="edit-save">保存</button>
        </div>
      </div>
    </div>

  <div class="modal hide" id="add-modal" role="dialog" aria-modal="true" aria-labelledby="add-title">
    <div class="modal-card">
      <div class="modal-head" id="add-title">添加订阅源</div>
      <div class="modal-body">
        <textarea id="add-input" placeholder="每行一个订阅链接，例如：&#10;https://example.com/sub?token=xxx"></textarea>
      </div>
      <div class="modal-foot">
        <button class="btn" id="add-cancel">取消</button>
        <button class="btn primary" id="add-confirm">添加</button>
      </div>
    </div>
  </div>
</div>`;
