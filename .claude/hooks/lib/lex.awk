# Splits a shell command into simple commands.
#
# Output: one line per simple command, each word followed by \037. Newlines
# inside a word become \036. Redirection operators are words starting with \035.
# Commands inside $(...), backticks, <(...) and subshells get their own lines;
# the surrounding word keeps the placeholder "$()". Heredoc bodies are dropped,
# except that an unquoted body containing a substitution is analyzed.
#
# Exit status 3 means the input could not be parsed.

{ s = s (NR > 1 ? "\n" : "") $0 }

function addc(c) { cur[d] = cur[d] c; has[d] = 1 }

function endword() {
  if (!has[d]) return
  gsub(/\n/, "\036", cur[d])
  if (want_delim[d]) {
    nh++
    hdelim[nh] = cur[d]
    hquoted[nh] = quoted[d]
    hstrip[nh] = want_delim[d] == 2
    want_delim[d] = 0
  } else {
    seg[d] = seg[d] cur[d] "\037"
  }
  cur[d] = ""; has[d] = 0; quoted[d] = 0
}

function endseg() {
  endword()
  if (seg[d] != "") print seg[d]
  seg[d] = ""
}

function push(kind) {
  d++
  type[d] = kind; q[d] = ""; seg[d] = ""; cur[d] = ""; has[d] = 0
  paren[d] = 0; quoted[d] = 0; want_delim[d] = 0
}

function pop() {
  endseg()
  d--
  addc("$()")
}

function redirect(op) {
  if (has[d] && cur[d] ~ /^[0-9]+$/) { cur[d] = ""; has[d] = 0 }
  endword()
  seg[d] = seg[d] "\035" op "\037"
}

# Called with i on the newline that ends a line which opened heredocs.
function heredocs(    h, line, nl, body, test, done, extra) {
  extra = ""
  for (h = 1; h <= nh; h++) {
    body = ""; done = 0
    while (i < n && !done) {
      nl = index(substr(s, i + 1), "\n")
      if (nl == 0) { line = substr(s, i + 1); i = n }
      else { line = substr(s, i + 1, nl - 1); i += nl }
      test = line
      if (hstrip[h]) sub(/^\t+/, "", test)
      if (test == hdelim[h]) done = 1
      else body = body line "\n"
    }
    if (!done) exit (failed = 3)
    if (!hquoted[h] && (index(body, "$(") || index(body, "`"))) {
      gsub(/"/, "\\\\&", body)
      extra = extra ": \"" body "\"\n"
    }
  }
  nh = 0
  if (extra != "") {
    s = substr(s, 1, i) extra substr(s, i + 1)
    n = length(s)
  }
}

END {
  n = length(s)
  d = 0; type[0] = "top"; q[0] = ""; nh = 0; failed = 0

  for (i = 1; i <= n; i++) {
    c = substr(s, i, 1)
    two = substr(s, i, 2)

    if (q[d] == "\"") {
      if (c == "\"") q[d] = ""
      else if (c == "\\") {
        e = substr(s, i + 1, 1)
        if (e == "$" || e == "`" || e == "\"" || e == "\\") { addc(e); i++ }
        else if (e == "\n") i++
        else addc(c)
      }
      else if (two == "$(") { i++; push(")") }
      else if (c == "`") push("`")
      else addc(c)
      continue
    }

    if (c == "'") {
      end = index(substr(s, i + 1), "'")
      if (end == 0) exit (failed = 3)
      cur[d] = cur[d] substr(s, i + 1, end - 1); has[d] = 1; quoted[d] = 1
      i += end
    } else if (two == "$'") {
      # ANSI-C quoting can spell any command with escapes. Only plain text passes.
      end = index(substr(s, i + 2), "'")
      if (end == 0) exit (failed = 3)
      text = substr(s, i + 2, end - 1)
      if (index(text, "\\")) exit (failed = 3)
      cur[d] = cur[d] text; has[d] = 1
      i += end + 1
    } else if (c == "\"") {
      q[d] = "\""; has[d] = 1; quoted[d] = 1
    } else if (c == "\\") {
      e = substr(s, i + 1, 1)
      if (e != "\n" && e != "") { addc(e); quoted[d] = 1 }
      i++
    } else if (two == "$(") {
      i++; push(")")
    } else if (c == "`") {
      if (type[d] == "`") pop(); else push("`")
    } else if (c == " " || c == "\t") {
      endword()
    } else if (c == "#" && !has[d]) {
      nl = index(substr(s, i), "\n")
      if (nl == 0) i = n; else i += nl - 2
    } else if (c == "\n") {
      endseg()
      if (nh > 0) heredocs()
    } else if (two == "&>") {
      redirect(">"); i++
      if (substr(s, i + 1, 1) == ">") i++
    } else if (c == ";" || c == "&" || c == "|") {
      endseg()
    } else if (c == "(") {
      endseg(); paren[d]++
    } else if (c == ")") {
      if (paren[d] > 0) { endseg(); paren[d]-- }
      else if (type[d] == ")") pop()
      else endseg()
    } else if (two == "<(" || two == ">(") {
      endword(); i++; push(")")
    } else if (substr(s, i, 3) == "<<<") {
      redirect("<<<"); i += 2
    } else if (two == "<<") {
      endword(); i++
      want_delim[d] = 1
      if (substr(s, i + 1, 1) == "-") { want_delim[d] = 2; i++ }
    } else if (c == "<") {
      redirect("<")
      if (substr(s, i + 1, 1) == ">" || substr(s, i + 1, 1) == "&") i++
    } else if (c == ">") {
      redirect(">")
      e = substr(s, i + 1, 1)
      if (e == ">" || e == "&" || e == "|") i++
    } else {
      addc(c)
    }
  }

  # 'exit' inside END does not stop a later statement from changing the status.
  if (failed) exit failed
  if (d != 0 || q[0] != "") exit 3
  endseg()
}
