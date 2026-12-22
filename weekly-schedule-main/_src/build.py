css=open('_src/style.css',encoding='utf-8').read()
body=open('_src/body.html',encoding='utf-8').read()
js=open('_src/app.js',encoding='utf-8').read()
html=f'''<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>주간 일정 — 비즈니스테크팀</title>
<style>
{css}
</style>
</head>
<body>
{body}
<script>
{js}
</script>
</body>
</html>
'''
open('index.html','w',encoding='utf-8').write(html)
print('built',len(html))
