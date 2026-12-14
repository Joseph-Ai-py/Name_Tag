# 이전 NAME TAG 복원하기

2026-12-14에 기존 프로그램, 설계 문서, 예제, 이전 실험과 워크플로를 한 디렉터리로 옮겼습니다. 추적하던 파일 1,063개의 Git 객체와 상대 경로를 변경하지 않았습니다. 새 실행기는 이 디렉터리를 읽지 않습니다.

- [원본 전체 ZIP 받기](https://github.com/Joseph-Ai-py/Name_Tag/archive/830d4fba2fe808370a7bf29ffed6f999fdf7be9c.zip)
- [원본 커밋](https://github.com/Joseph-Ai-py/Name_Tag/commit/830d4fba2fe808370a7bf29ffed6f999fdf7be9c)
- [보관 브랜치](https://github.com/Joseph-Ai-py/Name_Tag/tree/archive/pre-studio-20261213-830d4fb)
- 원본 Git 트리와 이 디렉터리의 830d4fb 트리는 모두 `1b7ea79d3f0deac6d858ccfdb3a2ca99e7a3d8f2` 입니다.

기존 버전을 별도 폴더에 꺼내거나 동일한 압축본을 생성할 수 있습니다.

```sh
git worktree add --detach ../Name_Tag-legacy 830d4fba2fe808370a7bf29ffed6f999fdf7be9c
git archive --format=zip -9 --prefix=Name_Tag-830d4fb/ --output=../Name_Tag-830d4fb.zip 830d4fba2fe808370a7bf29ffed6f999fdf7be9c
git rev-parse HEAD:archive/830d4fb
```

Git 2.56.1에서 위 명령으로 만든 ZIP의 SHA-256은 `cd436c3b5d09ba639929cfce3cd709e6864d15cbdc5940c9abb404e0234a20f9` 입니다. GitHub가 제공하는 ZIP은 최상위 폴더명과 압축 방식이 다를 수 있습니다. 파일 내용은 Git 트리 해시로 확인하세요.
