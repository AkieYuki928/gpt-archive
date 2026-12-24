// Windows x64, Unicode paths. Use Windows URL conversion and the shell for launch.
#ifdef _MSC_VER
#include <windows.h>
#include <shellapi.h>
#include <shlwapi.h>
typedef WCHAR W;
#define start WinMainCRTStartup
#else
typedef unsigned short W;
typedef unsigned int DWORD;
extern DWORD GetEnvironmentVariableW(const W*,W*,DWORD);
extern DWORD GetModuleFileNameW(void*,W*,DWORD),GetFileAttributesW(const W*);
extern int MessageBoxW(void*,const W*,const W*,DWORD);
extern long long ShellExecuteW(void*,const W*,const W*,const W*,const W*,int);
extern int UrlCreateFromPathW(const W*,W*,DWORD*,DWORD);
extern void ExitProcess(DWORD);
#endif
static W page[4200],url[20000],args[28000],dir[4200];
static W *append(W *d,const W *s){while(*s)*d++=*s++;*d=0;return d;}
void start(void){
 const W *title=L"GPT Archive 0.2";
 DWORD n=GetModuleFileNameW(0,dir,4096),size=20000;
 if(n && n<4096){
  while(n&&dir[n-1]!='\\')--n;
  dir[n]=0;
  append(append(page,dir),L"index.html");
  if(n && GetFileAttributesW(page)!=0xffffffff){
   if(UrlCreateFromPathW(page,url,&size,0)>=0){
    W *p=append(args,L"--app=\"");
    p=append(p,url);
    p=append(p,L"\" --no-first-run --user-data-dir=\"");
    p=append(p,dir);append(p,L"data\"");
    // Use only the installed Edge binary. Never resolve an executable from the archive directory.
    static W edge[4200];
    for(int i=0;i<3;i++){
     DWORD len=GetEnvironmentVariableW(i==0?L"ProgramFiles(x86)":i==1?L"ProgramFiles":L"LOCALAPPDATA",edge,4096);
     if(!len||len>=4096)continue;
     append(edge+len,L"\\Microsoft\\Edge\\Application\\msedge.exe");
     if(GetFileAttributesW(edge)==0xffffffff)continue;
     if((long long)ShellExecuteW(0,L"open",edge,args,dir,1)>32)ExitProcess(0);
    }
   }
   if((long long)ShellExecuteW(0,L"open",page,0,dir,1)>32)ExitProcess(0);
   MessageBoxW(0,L"无法启动 Edge 或默认浏览器。请用新版 Edge 或 Chrome 打开同目录的 index.html。",title,16);
  }else MessageBoxW(0,L"缺少 index.html。请先完整解压 ZIP，再从解压后的目录启动。",title,16);
 }else MessageBoxW(0,L"无法读取程序路径。请将文件夹移动到更短的本地路径。",title,16);
 ExitProcess(1);
}
