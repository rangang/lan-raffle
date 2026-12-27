import re

# NOTE: 内置基础离线敏感与恶搞拦截词表，避免无外网环境下依赖云端内容审核接口
_BLOCKED_KEYWORDS: tuple[str, ...] = (
    "赌博",
    "博彩",
    "色情",
    "毒品",
    "代开发票",
    "诈骗",
    "傻逼",
    "操你",
    "fuck",
    "shit",
)

_HTML_TAG_PATTERN = re.compile(r"<[^>]+>")
_CONTROL_CHAR_PATTERN = re.compile(r"[\x00-\x1f\x7f]")
# NOTE: 运行时动态扩展词表，随场次自定义配置同步更新
_custom_blocked_words: list[str] = []


def set_custom_blocked_words(words: list[str]) -> None:
    """
    设置当前场次动态扩展敏感词表（自动去空与去重）
    """
    global _custom_blocked_words
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in words:
        item = sanitize_plain_text(raw)
        key = item.lower().replace(" ", "")
        if key and key not in seen:
            seen.add(key)
            cleaned.append(item)
    _custom_blocked_words = cleaned


def get_custom_blocked_words() -> list[str]:
    """
    获取当前已生效的动态扩展敏感词表副本
    """
    return list(_custom_blocked_words)


def sanitize_plain_text(raw: str) -> str:
    """
    剥离 HTML 标签与不可见控制字符，从源头配合前端文本节点渲染阻断 XSS 注入
    """
    without_tags = _HTML_TAG_PATTERN.sub("", raw)
    without_ctrl = _CONTROL_CHAR_PATTERN.sub("", without_tags)
    return without_ctrl.strip()


def contains_sensitive_word(text: str) -> bool:
    """
    检测昵称或弹幕是否包含内置或自定义违禁敏感词
    """
    normalized = text.lower().replace(" ", "")
    if any(word in normalized for word in _BLOCKED_KEYWORDS):
        return True
    return any(
        word.lower().replace(" ", "") in normalized
        for word in _custom_blocked_words
        if word.strip()
    )


def mask_identifier(identifier: str) -> str:
    """
    对手机号、工号或小票号进行公开展示脱敏，防止大屏泄露个人敏感信息
    """
    cleaned = identifier.strip()
    length = len(cleaned)
    if length == 0:
        return ""
    if length == 11 and cleaned.isdigit():
        return f"{cleaned[:3]}****{cleaned[-4:]}"
    if length <= 3:
        return f"{cleaned[0]}**"
    if length <= 6:
        return f"{cleaned[:1]}***{cleaned[-1:]}"
    return f"{cleaned[:2]}***{cleaned[-2:]}"
