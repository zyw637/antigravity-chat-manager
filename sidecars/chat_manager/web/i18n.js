(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.ChatManagerI18n = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SUPPORTED_LOCALES = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'es'];

  const LOCALE_LABELS = {
    en: 'English',
    'zh-Hans': '简体中文',
    'zh-Hant': '繁體中文',
    ja: '日本語',
    ko: '한국어',
    es: 'Español',
  };

  const MESSAGES = {
    en: {
      'tab.all': 'All',
      'tab.noProject': 'No Project',
      'group.today': 'Today',
      'group.yesterday': 'Yesterday',
      'group.dayBeforeYesterday': '2 Days Ago',
      'group.threeDaysAgo': '3+ Days Ago',
      'search.placeholder': 'Search conversations...',
      'filter.archived': 'Archived',
      'filter.archivedTitle': 'Switch to archived conversations',
      'action.refresh': 'Refresh list',
      'action.selectAll': 'Select all',
      'action.clear': 'Clear',
      'action.archive': 'Archive',
      'action.unarchive': 'Unarchive',
      'action.delete': 'Delete',
      'batch.selected': '{count} selected',
      'batch.archiveCount': 'Archive ({count})',
      'batch.unarchiveCount': 'Unarchive ({count})',
      'batch.deleteCount': 'Delete ({count})',
      'state.loading': 'Loading conversations...',
      'state.emptySearch': 'No matching conversations',
      'state.emptyArchived': 'No archived conversations in this category',
      'state.empty': 'No conversations in this category',
      'state.loadFailed': 'Failed to load',
      'state.operationFailed': 'Operation failed',
      'tooltip.updatedAt': 'Updated: {time}',
      'modal.deleteTitle': 'Delete conversations?',
      'modal.deleteDesc': 'Permanently delete {count} conversation(s). This action cannot be undone.',
      'modal.localDeleteNotice': 'Offline local mode: deletion only removes local files and will not sync to the cloud.',
      'modal.moreCount': '...and {count} total',
      'modal.cancel': 'Cancel',
      'modal.confirmDelete': 'Delete Permanently',
      'toast.archived': '{label}: {ok} conversation(s)',
      'toast.archivedPartial': '{label}: {ok} succeeded, {failed} failed',
      'toast.deleted': 'Permanently deleted {ok} conversation(s)',
      'toast.deletedPartial': 'Deleted {ok}, {failed} failed',
      'toast.opening': 'Opening conversation...',
      'toast.copiedId': 'Conversation ID copied (IDE does not expose a direct open-by-ID command)',
      'dialog.copiedId': 'Antigravity IDE did not match a built-in command to open by ID. The conversation ID has been copied to your clipboard.',
      'dialog.viewCommands': 'View Available Commands',
      'language.pickPlaceholder': 'Select Chat Manager display language',
      'language.autoLabel': 'Auto (Follow IDE)',
      'language.autoDetail': 'Currently resolved: {resolved}',
      'time.min': '{n}m',
      'time.hour': '{n}h',
      'time.day': '{n}d',
      'badge.running': 'Running',
      'toast.openInPanel': 'Open conversation in Antigravity ({id})',
    },
    'zh-Hans': {
      'tab.all': '全部',
      'tab.noProject': '无项目',
      'group.today': '今天',
      'group.yesterday': '昨天',
      'group.dayBeforeYesterday': '前天',
      'group.threeDaysAgo': '3天前',
      'search.placeholder': '搜索会话标题...',
      'filter.archived': '已归档',
      'filter.archivedTitle': '切换到已归档会话',
      'action.refresh': '刷新列表',
      'action.selectAll': '全选当前',
      'action.clear': '取消',
      'action.archive': '归档',
      'action.unarchive': '取消归档',
      'action.delete': '删除',
      'batch.selected': '已选 {count} 项',
      'batch.archiveCount': '归档 ({count})',
      'batch.unarchiveCount': '取消归档 ({count})',
      'batch.deleteCount': '删除 ({count})',
      'state.loading': '正在加载会话记录...',
      'state.emptySearch': '没有匹配的会话记录',
      'state.emptyArchived': '当前分类下暂无已归档会话',
      'state.empty': '当前分类下暂无会话记录',
      'state.loadFailed': '加载失败',
      'state.operationFailed': '操作失败',
      'tooltip.updatedAt': '更新时间：{time}',
      'modal.deleteTitle': '确认删除会话？',
      'modal.deleteDesc': '将永久删除 {count} 条会话记录，此操作不可恢复。',
      'modal.localDeleteNotice': '当前为本地离线模式，删除仅清理本机文件，不会同步云端。',
      'modal.moreCount': '...等共 {count} 条',
      'modal.cancel': '取消',
      'modal.confirmDelete': '确认删除',
      'toast.archived': '已{label} {ok} 条会话',
      'toast.archivedPartial': '已{label} {ok} 条，失败 {failed} 条',
      'toast.deleted': '已永久删除 {ok} 条会话',
      'toast.deletedPartial': '已删除 {ok} 条，失败 {failed} 条',
      'toast.opening': '正在打开会话...',
      'toast.copiedId': '当前 IDE 未暴露按 ID 直跳命令，已复制会话 ID（可在输出面板查看可用命令）',
      'dialog.copiedId': 'Antigravity IDE 未匹配到按 ID 直接打开会话的内置命令，已复制会话 ID 到剪贴板。',
      'dialog.viewCommands': '查看可用命令',
      'language.pickPlaceholder': '选择 Chat Manager 显示语言',
      'language.autoLabel': '自动（跟随 IDE）',
      'language.autoDetail': '当前匹配：{resolved}',
      'time.min': '{n}分钟',
      'time.hour': '{n}小时',
      'time.day': '{n}天',
      'badge.running': '运行中',
      'toast.openInPanel': '请在 Antigravity 面板中打开会话 ({id})',
    },
    'zh-Hant': {
      'tab.all': '全部',
      'tab.noProject': '無專案',
      'group.today': '今天',
      'group.yesterday': '昨天',
      'group.dayBeforeYesterday': '前天',
      'group.threeDaysAgo': '3天前',
      'search.placeholder': '搜尋對話標題...',
      'filter.archived': '已封存',
      'filter.archivedTitle': '切換到已封存對話',
      'action.refresh': '重新整理清單',
      'action.selectAll': '全選目前',
      'action.clear': '取消',
      'action.archive': '封存',
      'action.unarchive': '取消封存',
      'action.delete': '刪除',
      'batch.selected': '已選 {count} 項',
      'batch.archiveCount': '封存 ({count})',
      'batch.unarchiveCount': '取消封存 ({count})',
      'batch.deleteCount': '刪除 ({count})',
      'state.loading': '正在載入對話記錄...',
      'state.emptySearch': '沒有符合的對話記錄',
      'state.emptyArchived': '目前分類下尚無已封存對話',
      'state.empty': '目前分類下尚無對話記錄',
      'state.loadFailed': '載入失敗',
      'state.operationFailed': '操作失敗',
      'tooltip.updatedAt': '更新時間：{time}',
      'modal.deleteTitle': '確認刪除對話？',
      'modal.deleteDesc': '將永久刪除 {count} 筆對話記錄，此操作無法復原。',
      'modal.localDeleteNotice': '目前為本機離線模式，刪除僅清理本機檔案，不會同步雲端。',
      'modal.moreCount': '...等共 {count} 筆',
      'modal.cancel': '取消',
      'modal.confirmDelete': '確認刪除',
      'toast.archived': '已{label} {ok} 筆對話',
      'toast.archivedPartial': '已{label} {ok} 筆，失敗 {failed} 筆',
      'toast.deleted': '已永久刪除 {ok} 筆對話',
      'toast.deletedPartial': '已刪除 {ok} 筆，失敗 {failed} 筆',
      'toast.opening': '正在開啟對話...',
      'toast.copiedId': '目前 IDE 未提供按 ID 直接開啟命令，已複製對話 ID',
      'dialog.copiedId': 'Antigravity IDE 未匹配到按 ID 直接開啟對話的內建命令，已將對話 ID 複製到剪貼簿。',
      'dialog.viewCommands': '檢視可用命令',
      'language.pickPlaceholder': '選擇 Chat Manager 顯示語言',
      'language.autoLabel': '自動（跟隨 IDE）',
      'language.autoDetail': '目前對應：{resolved}',
      'time.min': '{n}分鐘',
      'time.hour': '{n}小時',
      'time.day': '{n}天',
      'badge.running': '執行中',
      'toast.openInPanel': '請在 Antigravity 面板中開啟對話 ({id})',
    },
    ja: {
      'tab.all': 'すべて',
      'tab.noProject': 'プロジェクトなし',
      'group.today': '今日',
      'group.yesterday': '昨日',
      'group.dayBeforeYesterday': '一昨日',
      'group.threeDaysAgo': '3日以上前',
      'search.placeholder': '会話タイトルを検索...',
      'filter.archived': 'アーカイブ済み',
      'filter.archivedTitle': 'アーカイブ済みの会話に切り替え',
      'action.refresh': 'リストを更新',
      'action.selectAll': 'すべて選択',
      'action.clear': 'クリア',
      'action.archive': 'アーカイブ',
      'action.unarchive': 'アーカイブ解除',
      'action.delete': '削除',
      'batch.selected': '{count} 件選択',
      'batch.archiveCount': 'アーカイブ ({count})',
      'batch.unarchiveCount': 'アーカイブ解除 ({count})',
      'batch.deleteCount': '削除 ({count})',
      'state.loading': '会話履歴を読み込み中...',
      'state.emptySearch': '一致する会話が見つかりません',
      'state.emptyArchived': 'この分類にアーカイブ済みの会話はありません',
      'state.empty': 'この分類に会話履歴はまだありません',
      'state.loadFailed': '読み込みに失敗しました',
      'state.operationFailed': '操作に失敗しました',
      'tooltip.updatedAt': '更新日時：{time}',
      'modal.deleteTitle': '会話を削除しますか？',
      'modal.deleteDesc': '{count} 件の会話履歴を完全に削除します。この操作は元に戻せません。',
      'modal.localDeleteNotice': 'ローカルオフラインモードのため、削除はこの端末のファイルのみ対象となりクラウドには同期されません。',
      'modal.moreCount': '...ほか計 {count} 件',
      'modal.cancel': 'キャンセル',
      'modal.confirmDelete': '完全に削除',
      'toast.archived': '{ok} 件の会話を{label}しました',
      'toast.archivedPartial': '{ok} 件を{label}、{failed} 件失敗',
      'toast.deleted': '{ok} 件の会話を完全に削除しました',
      'toast.deletedPartial': '{ok} 件削除、{failed} 件失敗',
      'toast.opening': '会話を開いています...',
      'toast.copiedId': '会話 ID をコピーしました（IDE に直接開くコマンドがありません）',
      'dialog.copiedId': 'Antigravity IDE で ID 指定の直接オープンコマンドが見つからなかったため、会話 ID をクリップボードにコピーしました。',
      'dialog.viewCommands': '利用可能なコマンドを表示',
      'language.pickPlaceholder': 'Chat Manager の表示言語を選択',
      'language.autoLabel': '自動（IDE に合わせる）',
      'language.autoDetail': '現在の適用言語：{resolved}',
      'time.min': '{n}分',
      'time.hour': '{n}時間',
      'time.day': '{n}日',
      'badge.running': '実行中',
      'toast.openInPanel': 'Antigravity パネルで会話を開いてください ({id})',
    },
    ko: {
      'tab.all': '전체',
      'tab.noProject': '프로젝트 없음',
      'group.today': '오늘',
      'group.yesterday': '어제',
      'group.dayBeforeYesterday': '그제',
      'group.threeDaysAgo': '3일 전 이상',
      'search.placeholder': '대화 제목 검색...',
      'filter.archived': '보관됨',
      'filter.archivedTitle': '보관된 대화로 전환',
      'action.refresh': '목록 새로고침',
      'action.selectAll': '전체 선택',
      'action.clear': '취소',
      'action.archive': '보관',
      'action.unarchive': '보관 해제',
      'action.delete': '삭제',
      'batch.selected': '{count}개 선택됨',
      'batch.archiveCount': '보관 ({count})',
      'batch.unarchiveCount': '보관 해제 ({count})',
      'batch.deleteCount': '삭제 ({count})',
      'state.loading': '대화 기록 불러오는 중...',
      'state.emptySearch': '일치하는 대화가 없습니다',
      'state.emptyArchived': '이 분류에 보관된 대화가 없습니다',
      'state.empty': '이 분류에 대화 기록이 없습니다',
      'state.loadFailed': '불러오기 실패',
      'state.operationFailed': '작업 실패',
      'tooltip.updatedAt': '업데이트: {time}',
      'modal.deleteTitle': '대화를 삭제하시겠습니까?',
      'modal.deleteDesc': '{count}개의 대화 기록을 영구 삭제합니다. 이 작업은 되돌릴 수 없습니다.',
      'modal.localDeleteNotice': '로컬 오프라인 모드입니다. 삭제 시 이 기기의 파일만 정리되며 클라우드에는 동기화되지 않습니다.',
      'modal.moreCount': '...외 총 {count}개',
      'modal.cancel': '취소',
      'modal.confirmDelete': '영구 삭제',
      'toast.archived': '{ok}개 대화 {label} 완료',
      'toast.archivedPartial': '{ok}개 {label}, {failed}개 실패',
      'toast.deleted': '{ok}개 대화를 영구 삭제했습니다',
      'toast.deletedPartial': '{ok}개 삭제, {failed}개 실패',
      'toast.opening': '대화를 여는 중...',
      'toast.copiedId': '대화 ID가 복사되었습니다 (IDE가 ID 직접 열기 명령을 지원하지 않음)',
      'dialog.copiedId': 'Antigravity IDE에서 ID로 대화를 바로 여는 기본 명령을 찾지 못해 대화 ID를 클립보드에 복사했습니다.',
      'dialog.viewCommands': '사용 가능한 명령 보기',
      'language.pickPlaceholder': 'Chat Manager 표시 언어 선택',
      'language.autoLabel': '자동 (IDE 따름)',
      'language.autoDetail': '현재 적용: {resolved}',
      'time.min': '{n}분',
      'time.hour': '{n}시간',
      'time.day': '{n}일',
      'badge.running': '실행 중',
      'toast.openInPanel': 'Antigravity 패널에서 대화를 열어 주세요 ({id})',
    },
    es: {
      'tab.all': 'Todo',
      'tab.noProject': 'Sin proyecto',
      'group.today': 'Hoy',
      'group.yesterday': 'Ayer',
      'group.dayBeforeYesterday': 'Anteayer',
      'group.threeDaysAgo': 'Hace 3+ días',
      'search.placeholder': 'Buscar conversaciones...',
      'filter.archived': 'Archivadas',
      'filter.archivedTitle': 'Ver conversaciones archivadas',
      'action.refresh': 'Actualizar lista',
      'action.selectAll': 'Seleccionar todo',
      'action.clear': 'Limpiar',
      'action.archive': 'Archivar',
      'action.unarchive': 'Desarchivar',
      'action.delete': 'Eliminar',
      'batch.selected': '{count} seleccionadas',
      'batch.archiveCount': 'Archivar ({count})',
      'batch.unarchiveCount': 'Desarchivar ({count})',
      'batch.deleteCount': 'Eliminar ({count})',
      'state.loading': 'Cargando conversaciones...',
      'state.emptySearch': 'No hay conversaciones coincidentes',
      'state.emptyArchived': 'No hay conversaciones archivadas en esta categoría',
      'state.empty': 'Aún no hay conversaciones en esta categoría',
      'state.loadFailed': 'Error al cargar',
      'state.operationFailed': 'Operación fallida',
      'tooltip.updatedAt': 'Actualizado: {time}',
      'modal.deleteTitle': '¿Eliminar conversaciones?',
      'modal.deleteDesc': 'Se eliminarán permanentemente {count} conversaciones. Esta acción no se puede deshacer.',
      'modal.localDeleteNotice': 'Modo local sin conexión: la eliminación solo borra los archivos locales y no se sincroniza con la nube.',
      'modal.moreCount': '...y {count} en total',
      'modal.cancel': 'Cancelar',
      'modal.confirmDelete': 'Eliminar definitivamente',
      'toast.archived': '{label}: {ok} conversación(es)',
      'toast.archivedPartial': '{label}: {ok} exitosas, {failed} fallidas',
      'toast.deleted': 'Se eliminaron permanentemente {ok} conversación(es)',
      'toast.deletedPartial': 'Eliminadas: {ok}, fallidas: {failed}',
      'toast.opening': 'Abriendo conversación...',
      'toast.copiedId': 'ID de conversación copiado (el IDE no expone comando directo por ID)',
      'dialog.copiedId': 'Antigravity IDE no encontró un comando integrado para abrir por ID. El ID de la conversación se copió al portapapeles.',
      'dialog.viewCommands': 'Ver comandos disponibles',
      'language.pickPlaceholder': 'Selecciona el idioma de Chat Manager',
      'language.autoLabel': 'Automático (Seguir IDE)',
      'language.autoDetail': 'Idioma actual: {resolved}',
      'time.min': '{n}m',
      'time.hour': '{n}h',
      'time.day': '{n}d',
      'badge.running': 'En ejecución',
      'toast.openInPanel': 'Abre esta conversación en Antigravity ({id})',
    },
  };

  function normalizeEnvLocale(raw) {
    const code = String(raw || '').trim().toLowerCase().replace(/_/g, '-');
    if (!code) return 'en';
    if (
      code === 'zh-tw' ||
      code === 'zh-hk' ||
      code === 'zh-mo' ||
      code.startsWith('zh-hant')
    ) {
      return 'zh-Hant';
    }
    if (code === 'zh' || code.startsWith('zh-')) {
      return 'zh-Hans';
    }
    if (code === 'ja' || code.startsWith('ja-')) {
      return 'ja';
    }
    if (code === 'ko' || code.startsWith('ko-')) {
      return 'ko';
    }
    if (code === 'es' || code.startsWith('es-')) {
      return 'es';
    }
    return 'en';
  }

  function resolveLocale(configured, envLanguage) {
    if (configured && configured !== 'auto') {
      if (SUPPORTED_LOCALES.includes(configured)) {
        return configured;
      }
      return normalizeEnvLocale(configured);
    }
    return normalizeEnvLocale(envLanguage);
  }

  function t(locale, key, params) {
    const dict = MESSAGES[locale] || MESSAGES.en;
    let text = dict[key] ?? MESSAGES.en[key] ?? key;
    if (params && typeof params === 'object') {
      for (const [k, v] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return text;
  }

  const MS_PER_MINUTE = 60 * 1000;
  const MS_PER_HOUR = 60 * MS_PER_MINUTE;
  const MS_PER_DAY = 24 * MS_PER_HOUR;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function parseTimestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'string' || !value) return NaN;
    return Date.parse(value);
  }

  function calendarDayDiff(targetMs, nowMs = Date.now()) {
    if (!Number.isFinite(targetMs)) return 9999;
    const tDate = new Date(targetMs);
    const nDate = new Date(nowMs);
    const tMid = new Date(tDate.getFullYear(), tDate.getMonth(), tDate.getDate()).getTime();
    const nMid = new Date(nDate.getFullYear(), nDate.getMonth(), nDate.getDate()).getTime();
    return Math.round((nMid - tMid) / MS_PER_DAY);
  }

  function getTimeGroupKey(isoOrMs, nowMs = Date.now()) {
    const diff = calendarDayDiff(parseTimestamp(isoOrMs), nowMs);
    if (diff <= 0) return 'today';
    if (diff === 1) return 'yesterday';
    if (diff === 2) return 'day_before_yesterday';
    return 'three_days_ago';
  }

  function formatRelativeTime(locale, isoOrMs, nowMs = Date.now()) {
    const ts = parseTimestamp(isoOrMs);
    if (!Number.isFinite(ts)) return '';
    const diffMs = Math.max(0, nowMs - ts);
    const diffMin = Math.floor(diffMs / MS_PER_MINUTE);
    if (diffMin < 60) return t(locale, 'time.min', { n: Math.max(1, diffMin) });
    const diffHr = Math.floor(diffMs / MS_PER_HOUR);
    if (diffHr < 24) return t(locale, 'time.hour', { n: diffHr });
    return t(locale, 'time.day', { n: Math.max(1, calendarDayDiff(ts, nowMs)) });
  }

  function formatFullDateTime(isoOrMs) {
    const ts = parseTimestamp(isoOrMs);
    if (!Number.isFinite(ts)) return '';
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  return {
    SUPPORTED_LOCALES,
    LOCALE_LABELS,
    MESSAGES,
    normalizeEnvLocale,
    resolveLocale,
    t,
    escapeHtml,
    parseTimestamp,
    calendarDayDiff,
    getTimeGroupKey,
    formatRelativeTime,
    formatFullDateTime,
  };
});
