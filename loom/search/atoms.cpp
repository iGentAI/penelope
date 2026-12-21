// The 105 laws. A time-symmetric two-state switch without pure reflection is a perfect matching of the
// 8 points (state, side): entering at one point means leaving at its partner, in either direction.
// This program classifies them and searches, for each, the smallest gadgets a woven computer needs.
//   g++ -O3 -march=native -std=c++20 atoms.cpp -o atoms && ./atoms classes | ./atoms search <class> <what> <maxcells>
#include <bits/stdc++.h>
using namespace std;
typedef array<int8_t,8> M;            // m[4*s+side] = partner; sides 0 N 1 E 2 S 3 W
static vector<M> all;
static void gen(M m){ int i=0; while(i<8&&m[i]>=0)i++; if(i==8){all.push_back(m);return;} for(int j=i+1;j<8;j++) if(m[j]<0){ M n=m; n[i]=j; n[j]=i; gen(n);} }
static int side(int s,int t){ // apply symmetry t (0..7): reflection E<->W first, then rotation
  if(t>=4) s = s==1?3:s==3?1:s; return (s+t)%4; }
static M image(const M&m,int t,bool sw){ M r; for(int p=0;p<8;p++){ auto f=[&](int q){ return (((q>>2)^(sw?1:0))<<2)|side(q&3,t); }; r[f(p)]=f(m[p]); } return r; }
static M canon(const M&m){ M b=m; for(int t=0;t<8;t++) for(int w=0;w<2;w++) b=min(b,image(m,t,w)); return b; }
static string show(const M&m){ static const char*S="NESW"; string r; for(int p=0;p<8;p++) if(m[p]>p){ if(r.size())r+=" "; r+=char('0'+(p>>2)); r+=S[p&3]; r+="-"; r+=char('0'+(m[p]>>2)); r+=S[m[p]&3]; } return r; }

// matter: 0 void, 1 '/', 2 '\', then switches: 3 + 2*object + state
struct Law { vector<M> obj; };
static Law law_of(const M&c){ Law l; set<M> seen; for(int t=0;t<8;t++){ M a=image(c,t,false), b=image(c,t,true); M k=min(a,b); if(seen.insert(k).second) l.obj.push_back(a);} return l; }
static const int DX[4]={0,1,0,-1}, DY[4]={-1,0,1,0};

struct Port{ int x,y,d; };            // entering: first cell and direction; leaving: last cell and direction
struct Move{ int from,to; bool flip; int entry, exit; }; // from configuration to configuration
struct Spec{ int w,h; vector<Port> in,out; vector<array<int,4>> mv; }; // mv: {config before, config after, in port, out port}
struct Solver{
  Law L; Spec S; int maxc; long long nodes=0, limit; bool found=false; vector<int8_t> best; int bestc=1e9; double t0;
  int8_t cell[2][64]; bool known[2]; int cost=0; // cell[c][i] matter in configuration c, -1 unknown
  int8_t cur[64]; int phase; vector<int8_t> sol0, sol1; int W,H;
  // during a phase `cur` holds the evolving matter; unknown cells are guessed once for all configurations
  bool run(int ph){
    if(ph==(int)S.mv.size()){ found=true; if(cost<bestc){bestc=cost; sol0.assign(cell[0],cell[0]+W*H); sol1.assign(cell[1],cell[1]+W*H);} return true; }
    auto&m=S.mv[ph]; int8_t save[64]; memcpy(save,cur,sizeof save); memcpy(cur,cell[m[0]],sizeof cur); const Port&p=S.in[m[2]]; bool r=walk(ph,p.x,p.y,p.d,0); memcpy(cur,save,sizeof save); return r;
  }
  bool finish(int ph){ // left through the right port: does the configuration fit?
    auto&m=S.mv[ph]; int c1=m[1];
    if(known[c1]){ for(int i=0;i<W*H;i++){ int a=cur[i], b=cell[c1][i]; if(a!=b) return false; } return run(ph+1); }
    known[c1]=true; int8_t sv[64]; memcpy(sv,cell[c1],sizeof sv); memcpy(cell[c1],cur,sizeof cur); bool r=run(ph+1); memcpy(cell[c1],sv,sizeof sv); known[c1]=false; return r;
  }
  bool walk(int ph,int x,int y,int d,int steps){
    for(;;){
      if(++nodes>limit) return true; if(steps++>64) return false;
      if(x<0||y<0||x>=W||y>=H){ const Port&o=S.out[S.mv[ph][3]]; if(d==o.d && x==o.x+DX[d] && y==o.y+DY[d]) return finish(ph); return false; }
      int i=y*W+x; int c=cur[i];
      if(c<0){ // first visit ever: guess
        int n=3+2*L.obj.size();
        for(int k=0;k<n;k++){ int dc=k?1:0; if(cost+dc>maxc || cost+dc>=bestc) continue; cost+=dc;
          int8_t a0=cell[0][i],a1=cell[1][i]; cell[0][i]=k; cell[1][i]=k; int8_t old=cur[i]; cur[i]=k; int8_t keep[64]; memcpy(keep,cur,sizeof keep);
          bool r=walk(ph,x,y,d,steps); memcpy(cur,keep,sizeof keep); cur[i]=old; cell[0][i]=a0; cell[1][i]=a1; cost-=dc; if(r&&nodes>limit) return true; }
        return false;
      }
      if(c==1) d = d^1; else if(c==2) d = 3-d; // '/': N<->E, S<->W   '\': N<->W, E<->S
      else if(c>=3){ const M&m=L.obj[(c-3)>>1]; int s=(c-3)&1, q=m[4*s+((d+2)&3)]; cur[i]=c-s+(q>>2); d=q&3; }
      x+=DX[d]; y+=DY[d];
    }
  }
  void print(const vector<int8_t>&g){ for(int y=0;y<H;y++){ for(int x=0;x<W;x++){ int c=g[y*W+x]; if(c<0||c==0) printf(" . "); else if(c==1) printf(" / "); else if(c==2) printf(" \\ "); else printf("%c%d ", char('A'+((c-3)>>1)), (c-3)&1); } printf("\n"); } }
};
// The TEST crosspoint: line in at the left on row r0; out at the right on row r0 when b=0, on row r1 when b=1; two rails
// carry the photon that knows the old value through the crosspoint while it flips the bit.
static Spec test_spec(int w,int h,int r0,int r1,int c0,int c1,bool up1,bool in1){ Spec s; s.w=w;s.h=h; s.in={{0,r0,1},{c0,0,2}, up1?Port{c1,h-1,0}:Port{c1,0,2}}; s.out={{w-1,r0,1},{w-1,r1,1},{c0,h-1,2}, up1?Port{c1,0,0}:Port{c1,h-1,2}}; s.mv={{0,0,0,0},{0,1,1,2},{1,1,0,1},{1,0,2,3}}; return s; }
// A CALL crosspoint: idle = 0, marked = 1. Column traffic passes when idle; a line calls down and is answered from above.
static Spec call_spec(int w,int h,int r,int c){ Spec s; s.w=w;s.h=h; s.in={{0,r,1},{c,0,2}}; s.out={{w-1,r,1},{c,h-1,2}}; s.mv={{0,0,1,1},{0,1,0,1},{1,0,1,0}}; return s; }

static bool solve(const Law&L,const Spec&S,int maxc,long long limit,Solver&V){ V.L=L; V.S=S; V.maxc=maxc; V.limit=limit; V.W=S.w; V.H=S.h; memset(V.cell,-1,sizeof V.cell); memset(V.cur,-1,sizeof V.cur); V.known[0]=true; V.known[1]=false; V.nodes=0; V.found=false; V.bestc=maxc+1; V.cost=0; V.run(0); return V.found; }

int main(int argc,char**argv){
  M e; e.fill(-1); gen(e); map<M,vector<int>> cls; for(size_t i=0;i<all.size();i++) cls[canon(all[i])].push_back(i);
  vector<M> reps; for(auto&k:cls) reps.push_back(k.first);
  if(argc<2||string(argv[1])=="classes"){ printf("%zu laws, %zu classes\n",all.size(),reps.size()); for(size_t i=0;i<reps.size();i++){ int fl=0,self=0; for(int p=0;p<8;p++) if(reps[i][p]>p){ if((p>>2)!=(reps[i][p]>>2)) fl++; if((p^4)==reps[i][p]) self++; } printf("%2zu  x%-2zu  objects %zu  flipping %d  bouncing %d   %s\n",i,cls[reps[i]].size(),law_of(reps[i]).obj.size(),fl,self,show(reps[i]).c_str()); } return 0; }
  int k=atoi(argv[2]); string what=argv[3]; int maxc=atoi(argv[4]); int maxw=argc>5?atoi(argv[5]):4; Law L=law_of(reps[k]); long long lim=argc>6?atoll(argv[6]):400000000LL; int best=99; auto t0=chrono::steady_clock::now();
  for(int area=1;area<=maxw*maxw && best==99;area++) for(int w=1;w<=maxw;w++){ if(area%w) continue; int h=area/w; if(h>maxw) continue; Solver V; auto take=[&](const char*nm,int r0,int r1,int c0,int c1,int up){ if(V.found&&V.bestc<best){ best=V.bestc; printf("class %d %s: %dx%d, %d pieces, rows %d %d, rails %d %d %s\n",k,nm,w,h,best,r0,r1,c0,c1,up?"second rail runs up":""); V.print(V.sol0); printf("  --\n"); V.print(V.sol1); fflush(stdout);} };
    if(what=="call"){ for(int r=0;r<h;r++) for(int c=0;c<w;c++){ solve(L,call_spec(w,h,r,c),maxc,lim,V); take("CALL",r,r,c,c,0);} }
    else for(int r0=0;r0<h;r0++) for(int r1=0;r1<h;r1++) if(r1!=r0) for(int c0=0;c0<w;c0++) for(int c1=0;c1<w;c1++) if(c1!=c0) for(int up=0;up<2;up++){ solve(L,test_spec(w,h,r0,r1,c0,c1,up,false),maxc,lim,V); take("TEST",r0,r1,c0,c1,up);} }
  if(best==99) printf("class %d %s: none with %d pieces in %dx%d (%.1fs)\n",k,what.c_str(),maxc,maxw,maxw,chrono::duration<double>(chrono::steady_clock::now()-t0).count());
}
