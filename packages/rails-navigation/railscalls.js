const vscode = require('vscode');

/**
 * RubyMine draws calls that Rails, RSpec and Rake give a meaning of their own (before_action, has_many, link_to) in another
 * color than calls of your methods. Ruby LSP calls both a method, so a theme cannot tell them apart.
 */
const words = (s) => s.trim().split(/\s+/);

/** Common as names of variables too, so they count only where a statement begins. */
const STATEMENTS = words(`
  accepts_nested_attributes_for alias_attribute after after_action after_all after_commit after_create after_create_commit after_destroy
  after_destroy_commit after_find after_initialize after_rollback after_save after_save_commit after_touch after_update after_update_commit
  after_validation append_after_action append_before_action around around_action around_create around_destroy around_save around_update
  attr_accessible attr_protected attr_readonly attribute background before before_action before_all before_create before_destroy before_save
  before_update before_validation belongs_to cattr_accessor class_attribute class_methods collection concern concerns config_accessor
  constraints context default_scope defaults delegate delegate_missing_to delete desc describe devise devise_for draw encrypts enum example
  extended factory fcontext fdescribe feature field fit fixtures generates_token_for get given given! has_and_belongs_to_many has_many
  has_many_attached has_one has_one_attached has_rich_text has_secure_password has_secure_token helper helper_method include_context
  include_examples included it it_behaves_like it_should_behave_like its layout let let! let_it_be mattr_accessor member mount namespace
  normalizes patch post prepend_after_action prepend_around_action prepend_before_action protect_from_forgery put rate_limit rescue_from
  resource resources root scenario scope sequence serialize setup shallow shared_context shared_examples shared_examples_for skip_after_action
  skip_around_action skip_before_action skip_forgery_protection specify store store_accessor subject subject! task teardown trait validate
  validates validates_associated validates_each validates_format_of validates_inclusion_of validates_length_of validates_numericality_of
  validates_presence_of validates_uniqueness_of validates_with xcontext xdescribe xit
`);
/** Clear anywhere in the code. */
const CALLS = words(`
  redirect_to redirect_back redirect_back_or_to render render_to_string respond_to respond_with send_data send_file url_for
  asset_path audio_tag auto_discovery_link_tag button_tag button_to capture check_box_tag collection_check_boxes collection_radio_buttons
  collection_select color_field_tag concat content_for content_tag csrf_meta_tags csp_meta_tag date_field_tag date_select datetime_field_tag
  distance_of_time_in_words email_field_tag favicon_link_tag field_set_tag fields_for file_field_tag form_for form_tag form_with
  grouped_collection_select grouped_options_for_select hidden_field_tag image_path image_submit_tag image_tag javascript_importmap_tags
  javascript_include_tag javascript_pack_tag javascript_tag label_tag link_to link_to_if link_to_unless link_to_unless_current mail_to
  number_field_tag number_to_currency number_to_human number_to_human_size number_to_percentage number_with_delimiter number_with_precision
  option_groups_from_collection_for_select options_for_select options_from_collection_for_select password_field_tag phone_field_tag
  phone_to pluralize preload_link_tag provide radio_button_tag range_field_tag rich_text_area_tag sanitize search_field_tag select_tag
  simple_fields_for simple_form_for simple_format sms_to strip_tags stylesheet_link_tag stylesheet_pack_tag submit_tag telephone_field_tag
  text_area_tag text_field_tag time_ago_in_words time_tag truncate turbo_frame_tag turbo_stream_from url_field_tag video_tag
`);
const list = (names) => names.map((w) => w.replace('!', '\\!')).sort((a, b) => b.length - a.length).join('|');
/** Neither `name:`, nor `name =`, nor `name.other`, nor a longer word. */
const AFTER = '(?![\\w!?:.\\[])(?!\\s*(?:[-+*/|&%]|\\|\\||&&)?=(?!=|>|~))';
const STATEMENT = new RegExp(`^(\\s*(?:RSpec\\.)?)(${list([...STATEMENTS, ...CALLS])})${AFTER}`);
/** After an operator, a bracket or a word that something can follow, but not after a dot, a colon or a quote. */
const CALL = new RegExp(`((?:^|[=\\-(\\[{,?|&!<>~;]|:\\s|\\b(?:return|and|or|not|if|unless|else|then|do|when|while|yield))\\s*)(${list(CALLS)})${AFTER}`, 'g');
/** Lines of Slim and Haml that hold Ruby: output, control, and an attribute given by code. */
const RUBY_IN_TEMPLATE = /^\s*(?:[=\-~&!]|[%.#\w][\w.#%-]*(?:[({\[]|\s*=|.*[\w-]=)|.*[#]\{)/;

/** Blanks out what is only text, keeping every position. */
const code = (line) => line.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, (s) => (s.includes('#{') ? s : s[0] + ' '.repeat(s.length - 2) + s[0]));

/** Where such calls are: `[line, from, to]`. */
function find(text, language) {
  const out = [];
  let inErb = false;
  text.split('\n').forEach((raw, i) => {
    if (raw.length > 2000) return;
    let line = code(raw);
    if (language === 'erb') {
      let ruby = '';
      for (let at = 0; at < raw.length;) {
        const next = raw.indexOf(inErb ? '%>' : '<%', at);
        const end = next < 0 ? raw.length : next + 2;
        ruby += inErb ? line.slice(at, next < 0 ? end : next) + (next < 0 ? '' : '  ') : ' '.repeat(end - at);
        if (next >= 0) inErb = !inErb;
        at = end;
      }
      line = ruby.replace(/^(\s*)#.*/, '$1');
    } else if (language !== 'ruby' && (/^\s*(?:\/|-#|\|)/.test(raw) || !RUBY_IN_TEMPLATE.test(raw))) return;
    if (language === 'ruby' && /^\s*#/.test(raw)) return;
    const comment = language === 'ruby' ? /\s#(?!\{).*$/.exec(line) : undefined;
    if (comment) line = line.slice(0, comment.index);
    const first = language === 'ruby' && STATEMENT.exec(line);
    if (first) out.push([i, first[1].length, first[1].length + first[2].length]);
    CALL.lastIndex = 0;
    for (let m; (m = CALL.exec(line));) {
      const from = m.index + m[1].length;
      if (!first || from > first[1].length) out.push([i, from, from + m[2].length]);
    }
  });
  return out;
}

const LANGUAGES = new Set(['ruby', 'erb', 'slim', 'haml', 'html.erb']);
let deco;

function draw(ed) {
  if (!deco || !LANGUAGES.has(ed.document.languageId)) return;
  const language = ed.document.languageId === 'html.erb' ? 'erb' : ed.document.languageId;
  ed.setDecorations(deco, find(ed.document.getText(), language).map(([l, a, b]) => new vscode.Range(l, a, l, b)));
}

function create() {
  if (deco) deco.dispose();
  const color = vscode.workspace.getConfiguration('ideKit').get('railsCalls.color');
  const { dark, light } = typeof color === 'string' ? { dark: color, light: color } : color || {};
  deco = dark || light ? vscode.window.createTextEditorDecorationType({ dark: dark ? { color: dark } : {}, light: light ? { color: light } : {} }) : undefined;
  vscode.window.visibleTextEditors.forEach(draw);
}

function activate(context) {
  let timer;
  create();
  context.subscriptions.push(
    { dispose: () => { clearTimeout(timer); if (deco) deco.dispose(); } },
    vscode.window.onDidChangeVisibleTextEditors((list) => list.forEach(draw)),
    vscode.workspace.onDidChangeTextDocument((e) => { clearTimeout(timer); timer = setTimeout(() => vscode.window.visibleTextEditors.filter((ed) => ed.document === e.document).forEach(draw), 120); }),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('ideKit.railsCalls.color')) create(); }),
  );
}

module.exports = { activate, find };
