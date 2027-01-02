#include "../app/src/main/cpp/ai/NeuralGameAgent.h"
#include <cassert>
#include <cmath>
#include <iostream>
int main(){
 using fling::NeuralGameAgent;
 NeuralGameAgent a(12345u),b(12345u),c(98765u);
 assert(a.weightsMagnitude()>0.f);
 assert(std::fabs(a.weightsMagnitude()-b.weightsMagnitude())<1e-6f);
 assert(std::fabs(a.weightsMagnitude()-c.weightsMagnitude())>1e-4f);
 NeuralGameAgent::Input input{.65f,-.25f,.55f,.1f,-.1f,.05f,0.f,0.f,1.f,0.f};
 NeuralGameAgent::Output target{.75f,-.2f,1.f};
 auto output=a.predict(input);
 for(float v:output)assert(std::isfinite(v));
 assert(output[0]>=-1.f&&output[0]<=1.f&&output[1]>=-1.f&&output[1]<=1.f);
 assert(output[2]>=0.f&&output[2]<=1.f);
 float initial=a.train(input,target,.03f);
 for(int i=0;i<1200;++i)a.train(input,target,.03f);
 float finalLoss=a.train(input,target,.03f);
 assert(finalLoss<initial*.15f&&a.updateCount()>1200u);
 NeuralGameAgent online(777u);
 for(int i=0;i<30;++i){auto state=input;state[0]=.8f-i*.01f;online.observeAndTrain(state,target,.025f,8);}
 assert(online.updateCount()>=240u);
 std::cout<<"NeuralGameAgent random initialization and online backprop passed.\n";
}
